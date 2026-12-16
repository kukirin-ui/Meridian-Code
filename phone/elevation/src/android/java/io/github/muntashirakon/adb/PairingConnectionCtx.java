// SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0

package io.github.muntashirakon.adb;

import android.annotation.SuppressLint;
import android.os.Build;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;

import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.lang.reflect.Method;
import java.net.Socket;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.InvalidKeyException;
import java.security.KeyManagementException;
import java.security.NoSuchAlgorithmException;
import java.security.PrivateKey;
import java.security.cert.Certificate;
import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.Objects;

import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;

// https://github.com/aosp-mirror/platform_system_core/blob/android-11.0.0_r1/adb/pairing_connection/pairing_connection.cpp
// Also based on Shizuku's implementation
@RequiresApi(Build.VERSION_CODES.GINGERBREAD)
public final class PairingConnectionCtx implements Closeable {
    public static final String TAG = PairingConnectionCtx.class.getSimpleName();

    public static final String EXPORTED_KEY_LABEL = "adb-label\u0000";
    public static final int EXPORT_KEY_SIZE = 64;

    private enum State {
        Ready,
        ExchangingMsgs,
        ExchangingPeerInfo,
        Stopped
    }

    enum Role {
        Client,
        Server,
    }

    private final String mHost;
    private final int mPort;
    private final byte[] mPswd;
    private final PeerInfo mPeerInfo;
    private final SSLContext mSslContext;
    private final Role mRole = Role.Client;

    private final Object mCloseLock = new Object();
    @Nullable private volatile Socket mSocket;
    @Nullable private volatile SSLSocket mTlsSocket;
    @Nullable private volatile DataInputStream mInputStream;
    @Nullable private volatile DataOutputStream mOutputStream;
    @Nullable private volatile PairingAuthCtx mPairingAuthCtx;
    private volatile State mState = State.Ready;
    private boolean mClosed;

    public PairingConnectionCtx(@NonNull String host, int port, @NonNull byte[] pswd, @NonNull KeyPair keyPair,
                                @NonNull String deviceName)
            throws NoSuchAlgorithmException, KeyManagementException, InvalidKeyException {
        this.mHost = Objects.requireNonNull(host);
        this.mPort = port;
        this.mPswd = Objects.requireNonNull(pswd).clone();
        this.mPeerInfo = new PeerInfo(PeerInfo.ADB_RSA_PUB_KEY, AndroidPubkey.encodeWithName((RSAPublicKey)
                keyPair.getPublicKey(), Objects.requireNonNull(deviceName)));
        this.mSslContext = SslUtils.getSslContext(keyPair);
    }

    public PairingConnectionCtx(@NonNull String host, int port, @NonNull byte[] pswd, @NonNull PrivateKey privateKey,
                                @NonNull Certificate certificate, @NonNull String deviceName)
            throws NoSuchAlgorithmException, KeyManagementException, InvalidKeyException {
        this(host, port, pswd, new KeyPair(Objects.requireNonNull(privateKey), Objects.requireNonNull(certificate)),
                deviceName);
    }

    public void start() throws IOException {
        synchronized (mCloseLock) {
            if (mClosed) throw new IOException("Connection was cancelled.");
            if (mState != State.Ready) throw new IOException("Connection is not ready yet.");
            mState = State.ExchangingMsgs;
        }

        // Start worker
        setupTlsConnection();

        for (; ; ) {
            switch (mState) {
                case ExchangingMsgs:
                    if (!doExchangeMsgs()) {
                        notifyResult();
                        throw new IOException("Exchanging message wasn't successful.");
                    }
                    mState = State.ExchangingPeerInfo;
                    break;
                case ExchangingPeerInfo:
                    if (!doExchangePeerInfo()) {
                        notifyResult();
                        throw new IOException("Could not exchange peer info.");
                    }
                    notifyResult();
                    return;
                case Ready:
                case Stopped:
                    throw new IOException("Connection closed with errors.");
            }
        }
    }

    private void notifyResult() {
        mState = State.Stopped;
    }

    private void setupTlsConnection() throws IOException {
        Socket socket = new Socket();
        synchronized (mCloseLock) {
            if (mClosed) {
                closeQuietly(socket);
                throw new IOException("Pairing cancelled.");
            }
            mSocket = socket;
        }
        socket.connect(new InetSocketAddress(mHost, mPort), 15_000);
        if (isClosed()) throw new IOException("Pairing cancelled.");

        SSLSocket sslSocket = (SSLSocket) mSslContext.getSocketFactory().createSocket(socket, mHost, mPort, true);
        synchronized (mCloseLock) {
            if (mClosed) {
                closeQuietly(sslSocket);
                throw new IOException("Pairing cancelled.");
            }
            mTlsSocket = sslSocket;
        }
        sslSocket.setTcpNoDelay(true);
        sslSocket.setSoTimeout(15_000);
        sslSocket.startHandshake();
        if (isClosed()) throw new IOException("Pairing cancelled.");
        Log.d(TAG, "Handshake succeeded.");

        DataInputStream input = new DataInputStream(sslSocket.getInputStream());
        DataOutputStream output = new DataOutputStream(sslSocket.getOutputStream());
        synchronized (mCloseLock) {
            if (mClosed) {
                closeQuietly(input);
                closeQuietly(output);
                throw new IOException("Pairing cancelled.");
            }
            mInputStream = input;
            mOutputStream = output;
        }

        byte[] keyMaterial = exportKeyingMaterial(sslSocket, EXPORT_KEY_SIZE);
        if (keyMaterial == null || keyMaterial.length == 0) throw new IOException("TLS exporter returned no key material.");
        byte[] passwordBytes = new byte[mPswd.length + keyMaterial.length];
        try {
            System.arraycopy(mPswd, 0, passwordBytes, 0, mPswd.length);
            System.arraycopy(keyMaterial, 0, passwordBytes, mPswd.length, keyMaterial.length);
            PairingAuthCtx auth = PairingAuthCtx.createAlice(passwordBytes);
            if (auth == null) throw new IOException("Unable to create PairingAuthCtx.");
            synchronized (mCloseLock) {
                if (mClosed) {
                    auth.destroy();
                    throw new IOException("Pairing cancelled.");
                }
                mPairingAuthCtx = auth;
            }
        } finally {
            Arrays.fill(keyMaterial, (byte) 0);
            Arrays.fill(passwordBytes, (byte) 0);
        }
    }

    private boolean isClosed() {
        synchronized (mCloseLock) { return mClosed; }
    }

    private static void closeQuietly(@Nullable java.io.Closeable closeable) {
        if (closeable == null) return;
        try { closeable.close(); } catch (IOException ignored) { }
    }

    private PairingAuthCtx auth() throws IOException {
        synchronized (mCloseLock) {
            if (mClosed || mPairingAuthCtx == null) throw new IOException("Pairing context is closed.");
            return mPairingAuthCtx;
        }
    }

    @SuppressLint("PrivateApi") // Conscrypt is a stable private API
    private byte[] exportKeyingMaterial(SSLSocket sslSocket, int length) throws SSLException {
        // Conscrypt#exportKeyingMaterial(SSLSocket socket, String label, byte[] context, int length): byte[]
        //          throws SSLException
        try {
            Class<?> conscryptClass;
            if (SslUtils.isCustomConscrypt()) {
                conscryptClass = Class.forName("org.conscrypt.Conscrypt");
            } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                // Although support for conscrypt has been added in Android 5.0 (Lollipop),
                // TLS1.3 isn't supported until Android 9 (Pie).
                throw new SSLException("TLSv1.3 isn't supported on your platform. Use custom Conscrypt library instead.");
            } else {
                conscryptClass = Class.forName("com.android.org.conscrypt.Conscrypt");
            }
            Method exportKeyingMaterial = conscryptClass.getMethod("exportKeyingMaterial", SSLSocket.class,
                    String.class, byte[].class, int.class);
            return (byte[]) exportKeyingMaterial.invoke(null, sslSocket, EXPORTED_KEY_LABEL, null, length);
        } catch (SSLException e) {
            throw e;
        } catch (Throwable th) {
            throw new SSLException(th);
        }
    }

    private void writeHeader(@NonNull PairingPacketHeader header, @NonNull byte[] payload) throws IOException {
        ByteBuffer buffer = ByteBuffer.allocate(PairingPacketHeader.PAIRING_PACKET_HEADER_SIZE)
                .order(ByteOrder.BIG_ENDIAN);
        header.writeTo(buffer);

        DataOutputStream output = mOutputStream;
        if (output == null) throw new IOException("Pairing output stream is closed.");
        output.write(buffer.array());
        output.write(payload);
    }

    @Nullable
    private PairingPacketHeader readHeader() throws IOException {
        byte[] bytes = new byte[PairingPacketHeader.PAIRING_PACKET_HEADER_SIZE];
        DataInputStream input = mInputStream;
        if (input == null) throw new IOException("Pairing input stream is closed.");
        input.readFully(bytes);
        ByteBuffer buffer = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN);
        return PairingPacketHeader.readFrom(buffer);
    }

    @NonNull
    private PairingPacketHeader createHeader(byte type, int payloadSize) {
        return new PairingPacketHeader(PairingPacketHeader.CURRENT_KEY_HEADER_VERSION, type, payloadSize);
    }

    private boolean checkHeaderType(byte expected, byte actual) {
        if (expected != actual) {
            Log.e(TAG, "Unexpected header type (expected=" + expected + " actual=" + actual + ")");
            return false;
        }
        return true;
    }

    private boolean doExchangeMsgs() throws IOException {
        PairingAuthCtx auth = auth();
        byte[] msg = auth.getMsg();
        try {
            PairingPacketHeader ourHeader = createHeader(PairingPacketHeader.SPAKE2_MSG, msg.length);
            writeHeader(ourHeader, msg);
        } finally {
            Arrays.fill(msg, (byte) 0);
        }

        PairingPacketHeader theirHeader = readHeader();
        if (theirHeader == null || !checkHeaderType(PairingPacketHeader.SPAKE2_MSG, theirHeader.type)) return false;
        byte[] theirMsg = new byte[theirHeader.payloadSize];
        try {
            DataInputStream input = mInputStream;
            if (input == null) throw new IOException("Pairing input stream is closed.");
            input.readFully(theirMsg);
            return auth.initCipher(theirMsg);
        } finally {
            Arrays.fill(theirMsg, (byte) 0);
        }
    }

    private boolean doExchangePeerInfo() throws IOException {
        PairingAuthCtx auth = auth();
        ByteBuffer buffer = ByteBuffer.allocate(PeerInfo.MAX_PEER_INFO_SIZE).order(ByteOrder.BIG_ENDIAN);
        byte[] outBuffer;
        try {
            mPeerInfo.writeTo(buffer);
            outBuffer = auth.encrypt(buffer.array());
        } finally {
            Arrays.fill(buffer.array(), (byte) 0);
        }
        if (outBuffer == null) {
            Log.e(TAG, "Failed to encrypt peer info");
            return false;
        }

        try {
            PairingPacketHeader ourHeader = createHeader(PairingPacketHeader.PEER_INFO, outBuffer.length);
            writeHeader(ourHeader, outBuffer);

            PairingPacketHeader theirHeader = readHeader();
            if (theirHeader == null || !checkHeaderType(PairingPacketHeader.PEER_INFO, theirHeader.type)) return false;
            byte[] theirMsg = new byte[theirHeader.payloadSize];
            try {
                DataInputStream input = mInputStream;
                if (input == null) throw new IOException("Pairing input stream is closed.");
                input.readFully(theirMsg);
                byte[] decryptedMsg = auth.decrypt(theirMsg);
                if (decryptedMsg == null) {
                    Log.e(TAG, "Unsupported payload while decrypting peer info.");
                    return false;
                }
                try {
                    if (decryptedMsg.length != PeerInfo.MAX_PEER_INFO_SIZE) {
                        Log.e(TAG, "Got size=" + decryptedMsg.length + " PeerInfo.size=" + PeerInfo.MAX_PEER_INFO_SIZE);
                        return false;
                    }
                    PeerInfo theirPeerInfo = PeerInfo.readFrom(ByteBuffer.wrap(decryptedMsg));
                    Log.d(TAG, theirPeerInfo.toString());
                    return true;
                } finally {
                    Arrays.fill(decryptedMsg, (byte) 0);
                }
            } finally {
                Arrays.fill(theirMsg, (byte) 0);
            }
        } finally {
            Arrays.fill(outBuffer, (byte) 0);
        }
    }

    @Override
    public void close() {
        Socket socket;
        SSLSocket tlsSocket;
        DataInputStream input;
        DataOutputStream output;
        PairingAuthCtx auth;
        synchronized (mCloseLock) {
            if (mClosed) return;
            mClosed = true;
            mState = State.Stopped;
            socket = mSocket; mSocket = null;
            tlsSocket = mTlsSocket; mTlsSocket = null;
            input = mInputStream; mInputStream = null;
            output = mOutputStream; mOutputStream = null;
            auth = mPairingAuthCtx; mPairingAuthCtx = null;
        }
        Arrays.fill(mPswd, (byte) 0);
        if (auth != null) auth.destroy();
        closeQuietly(input);
        closeQuietly(output);
        closeQuietly(tlsSocket);
        closeQuietly(socket);
    }

    private static class PeerInfo {
        public static final int MAX_PEER_INFO_SIZE = 1 << 13;

        public static final byte ADB_RSA_PUB_KEY = 0;
        public static final byte ADB_DEVICE_GUID = 0;

        @NonNull
        public static PeerInfo readFrom(@NonNull ByteBuffer buffer) {
            byte type = buffer.get();
            byte[] data = new byte[MAX_PEER_INFO_SIZE - 1];
            buffer.get(data);
            return new PeerInfo(type, data);
        }

        private final byte type;
        private final byte[] data = new byte[MAX_PEER_INFO_SIZE - 1];

        public PeerInfo(byte type, byte[] data) {
            this.type = type;
            System.arraycopy(data, 0, this.data, 0, Math.min(data.length, MAX_PEER_INFO_SIZE - 1));
        }

        public void writeTo(@NonNull ByteBuffer buffer) {
            buffer.put(type).put(data);
        }

        @NonNull
        @Override
        public String toString() {
            return "PeerInfo{" +
                    "type=" + type +
                    ", data=" + Arrays.toString(data) +
                    '}';
        }
    }

    private static class PairingPacketHeader {
        public static final byte CURRENT_KEY_HEADER_VERSION = 1;
        public static final byte MIN_SUPPORTED_KEY_HEADER_VERSION = 1;
        public static final byte MAX_SUPPORTED_KEY_HEADER_VERSION = 1;

        public static final int MAX_PAYLOAD_SIZE = 2 * PeerInfo.MAX_PEER_INFO_SIZE;
        public static final byte PAIRING_PACKET_HEADER_SIZE = 6;

        public static final byte SPAKE2_MSG = 0;
        public static final byte PEER_INFO = 1;

        @Nullable
        public static PairingPacketHeader readFrom(@NonNull ByteBuffer buffer) {
            byte version = buffer.get();
            byte type = buffer.get();
            int payload = buffer.getInt();
            if (version < MIN_SUPPORTED_KEY_HEADER_VERSION || version > MAX_SUPPORTED_KEY_HEADER_VERSION) {
                Log.e(TAG, "PairingPacketHeader version mismatch (us=" + CURRENT_KEY_HEADER_VERSION
                        + " them=" + version + ")");
                return null;
            }
            if (type != SPAKE2_MSG && type != PEER_INFO) {
                Log.e(TAG, "Unknown PairingPacket type " + type);
                return null;
            }
            if (payload <= 0 || payload > MAX_PAYLOAD_SIZE) {
                Log.e(TAG, "Header payload not within a safe payload size (size=" + payload + ")");
                return null;
            }
            return new PairingPacketHeader(version, type, payload);
        }

        private final byte version;
        private final byte type;
        private final int payloadSize;

        public PairingPacketHeader(byte version, byte type, int payloadSize) {
            this.version = version;
            this.type = type;
            this.payloadSize = payloadSize;
        }

        public void writeTo(@NonNull ByteBuffer buffer) {
            buffer.put(version).put(type).putInt(payloadSize);
        }

        @NonNull
        @Override
        public String toString() {
            return "PairingPacketHeader{" +
                    "version=" + version +
                    ", type=" + type +
                    ", payloadSize=" + payloadSize +
                    '}';
        }
    }
}
