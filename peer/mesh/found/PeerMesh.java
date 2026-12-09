// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/peer/PeerMesh.java, whole file (lines 1-337)
// SPDX-License-Identifier: Apache-2.0
package com.meridian.core.peer;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.Semaphore;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Core-owned LAN peer channel. All messages are bounded, TLS 1.3 only, and pin-authenticated. */
public final class PeerMesh implements AutoCloseable {
    private static final String TAG = "MeridianPeer";
    private static final String SERVICE = "_meridian-peer._tcp.";
    private static final int PORT = 39173;
    private static final long HEARTBEAT_MS = 4_000;
    private static final long LEASE_MS = 12_000;
    private final Context context;
    private final NsdManager nsd;
    /* 3.0.00: three pools, so a long-lived job never starves another. The accept loop has its own thread; a session (one
       at a time, plus one candidate being turned away) lives on the session pool; peer RPC handlers run on their own pool.
       core == max on each, so Java starts a thread for a job instead of parking it in the queue behind a session. */
    private final ExecutorService acceptor = Executors.newSingleThreadExecutor();
    private final ExecutorService io = new java.util.concurrent.ThreadPoolExecutor(3, 3, 30, TimeUnit.SECONDS, new java.util.concurrent.ArrayBlockingQueue<Runnable>(4), new java.util.concurrent.ThreadPoolExecutor.AbortPolicy());
    private final ExecutorService rpc = new java.util.concurrent.ThreadPoolExecutor(4, 4, 30, TimeUnit.SECONDS, new java.util.concurrent.ArrayBlockingQueue<Runnable>(8), new java.util.concurrent.ThreadPoolExecutor.AbortPolicy());
    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicBoolean sessionActive = new AtomicBoolean(false);
    private final Set<String> pins = Collections.synchronizedSet(new HashSet<>());
    private final Set<String> connectingCandidates = java.util.concurrent.ConcurrentHashMap.newKeySet();
    private volatile String activeServiceName = "";
    private volatile SSLContext tls;
    private volatile ServerSocket server;
    private volatile NsdManager.RegistrationListener registration;
    private volatile android.net.wifi.WifiManager.MulticastLock multicastLock;
    private volatile NsdManager.DiscoveryListener discovery;
    private volatile ScheduledFuture<?> heartbeatTask;
    private volatile long lastHeartbeat;
    private volatile String peerId = "" ;
    private volatile String leaderId = "" ;
    private volatile InetAddress candidateAddress;
    private volatile String status = "stopped";
    private volatile DataOutputStream activeOut;
    private final Object writeLock = new Object();
    private final ConcurrentHashMap<String, CompletableFuture<JSONObject>> pendingRequests = new ConcurrentHashMap<>();
    private final Semaphore inboundRpcSlots = new Semaphore(8);
    private volatile RequestHandler requestHandler;
    public interface RequestHandler { JSONObject handle(String method, JSONObject payload) throws Exception; }
    public void setRequestHandler(RequestHandler handler) { requestHandler = handler; }

    public interface Listener { void onStatus(String status, String peerId, long leaseRemainingMs); }
    private volatile Listener listener;

    public PeerMesh(Context context) {
        this.context = context.getApplicationContext();
        this.nsd = (NsdManager) this.context.getSystemService(Context.NSD_SERVICE);
        loadPins();
        try { ensureIdentity(); } catch (Exception e) { Log.e(TAG, "Peer identity creation failed", e); }
    }
    public void setListener(Listener listener) { this.listener = listener; }
    public String localFingerprint() throws Exception { return fingerprint(localCertificate()); }
    public String status() { return status; }
    public String peerId() { return peerId; }
    public String leaderId() { return leaderId; }

    /** Bounded request/response over the authenticated pinned TLS session. */
    public JSONObject request(String method, JSONObject payload, long timeoutMs) throws Exception {
        if (method == null || !method.matches("[a-zA-Z0-9_.-]{1,64}")) throw new IOException("Invalid RPC method");
        if (timeoutMs < 100 || timeoutMs > 30_000) throw new IOException("Timeout outside safe bounds");
        if (payload == null) payload = new JSONObject();
        if (PeerMeshProtocol.encodeFrame(payload.toString()).length > PeerMeshProtocol.MAX_FRAME_BYTES - 512) throw new IOException("RPC payload too large");
        DataOutputStream out = activeOut;
        if (out == null || peerId.isEmpty() || !"connected".equals(status)) throw new IOException("Peer unavailable");
        String id = UUID.randomUUID().toString();
        CompletableFuture<JSONObject> future = new CompletableFuture<>();
        synchronized (pendingRequests) { if (pendingRequests.size() >= 8) throw new IOException("Too many outstanding peer requests"); pendingRequests.put(id, future); }
        try {
            JSONObject req = new JSONObject().put("v",1).put("type","request").put("id",id).put("method",method).put("payload",payload);
            if (PeerMeshProtocol.encodeFrame(req.toString()).length > PeerMeshProtocol.MAX_FRAME_BYTES) throw new IOException("RPC frame too large");
            synchronized (writeLock) { if (out != activeOut) throw new IOException("Peer session changed"); writeFrame(out, req.toString()); }
            return future.get(timeoutMs, TimeUnit.MILLISECONDS);
        } finally { pendingRequests.remove(id); }
    }

    /** Explicit user-approved pin. Caller must show and compare both devices' fingerprints out-of-band. */
    public void approveFingerprint(String fingerprint) {
        if (!PeerMeshProtocol.validFingerprint(fingerprint))
            throw new IllegalArgumentException("Expected SHA-256 certificate fingerprint");
        pins.add(fingerprint.toUpperCase(java.util.Locale.ROOT));
        context.getSharedPreferences("peer-mesh", Context.MODE_PRIVATE).edit().putStringSet("pins", new HashSet<>(pins)).apply();
        rebuildTls();
    }
    public void revokeFingerprint(String fingerprint) {
        if (fingerprint != null) pins.remove(fingerprint.toUpperCase(java.util.Locale.ROOT));
        context.getSharedPreferences("peer-mesh", Context.MODE_PRIVATE).edit().putStringSet("pins", new HashSet<>(pins)).apply();
        rebuildTls();
    }
    private void loadPins() { pins.addAll(context.getSharedPreferences("peer-mesh", Context.MODE_PRIVATE).getStringSet("pins", Collections.emptySet())); }

    public synchronized void start() {
        if (!running.compareAndSet(false, true)) return;
        try {
            rebuildTls();
            if (tls == null) throw new IllegalStateException("TLS context unavailable");
            android.net.wifi.WifiManager wifi=(android.net.wifi.WifiManager)context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if(wifi!=null){multicastLock=wifi.createMulticastLock("meridian-peer-nsd");multicastLock.setReferenceCounted(false);multicastLock.acquire();}
            acceptor.execute(this::serverLoop);
            registerService();
            discover();
            heartbeatTask=timer.scheduleAtFixedRate(this::heartbeatTick, HEARTBEAT_MS, HEARTBEAT_MS, TimeUnit.MILLISECONDS);
            setStatus("discovering");
        } catch (Exception e) { setStatus("start-error:" + safe(e)); stop(); }
    }
    private synchronized void rebuildTls() {
        try { tls = buildTls(); } catch (Exception e) { Log.e(TAG, "TLS init failed", e); setStatus("tls-error"); }
    }
    private void ensureIdentity() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        String alias = "meridian-peer-identity";
        if (!ks.containsAlias(alias)) {
            KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC", "AndroidKeyStore");
            android.security.keystore.KeyGenParameterSpec spec = new android.security.keystore.KeyGenParameterSpec.Builder(alias,
                    android.security.keystore.KeyProperties.PURPOSE_SIGN | android.security.keystore.KeyProperties.PURPOSE_VERIFY)
                    .setDigests(android.security.keystore.KeyProperties.DIGEST_SHA256)
                    .setAlgorithmParameterSpec(new java.security.spec.ECGenParameterSpec("secp256r1"))
                    .build();
            kpg.initialize(spec); kpg.generateKeyPair();
        }
        if (ks.getCertificate(alias) == null) throw new IllegalStateException("Keystore identity has no certificate");
    }
    private SSLContext buildTls() throws Exception {
        ensureIdentity();
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()); kmf.init(ks, null);
        X509Certificate cert = localCertificate();
        X509TrustManager tm = new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException { checkPin(chain); }
            public void checkServerTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException { checkPin(chain); }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[]{cert}; }
            private void checkPin(X509Certificate[] chain) throws java.security.cert.CertificateException {
                if (chain == null || chain.length == 0) throw new java.security.cert.CertificateException("Missing peer certificate");
                try { String fp = fingerprint(chain[0]).toUpperCase(); if (!pins.contains(fp)) throw new java.security.cert.CertificateException("Peer certificate not pinned"); }
                catch (Exception e) { if (e instanceof java.security.cert.CertificateException) throw (java.security.cert.CertificateException)e; throw new java.security.cert.CertificateException(e); }
            }
        };
        SSLContext sc = SSLContext.getInstance("TLSv1.3"); sc.init(kmf.getKeyManagers(), new TrustManager[]{tm}, null); return sc;
    }
    private X509Certificate localCertificate() throws Exception { KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);return (X509Certificate)ks.getCertificate("meridian-peer-identity"); }
    public static String fingerprint(X509Certificate cert) throws Exception { byte[] d=MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());StringBuilder s=new StringBuilder();for(int i=0;i<d.length;i++){if(i>0)s.append(':');s.append(String.format(java.util.Locale.ROOT,"%02X",d[i]));}return s.toString(); }

    private void serverLoop() {
        try {
            SSLServerSocket ss=(SSLServerSocket)tls.getServerSocketFactory().createServerSocket(PORT);
            ss.setEnabledProtocols(new String[]{"TLSv1.3"}); ss.setNeedClientAuth(true);
            server=ss;
            if(!running.get()) { ss.close(); return; }
            while(running.get()) {
                Socket raw=ss.accept();
                /* a flood of idle connections from the LAN is turned away one by one; it never stops the accept loop */
                try { io.execute(()->handleIncoming(raw)); }
                catch(java.util.concurrent.RejectedExecutionException busy) { try { raw.close(); } catch(Exception ignored) { } }
            }
        } catch(Exception e) { if(running.get()) setStatus("server-error:"+safe(e)); }
    }
    private void handleIncoming(Socket raw) {
        try(SSLSocket s=(SSLSocket)raw) { s.setEnabledProtocols(new String[]{"TLSv1.3"});s.setSoTimeout(8_000);s.startHandshake();handleSession(s); }
        catch(Exception e) { Log.w(TAG,"Peer rejected",e); }
    }
    private void registerService() throws Exception {
        NsdServiceInfo info=new NsdServiceInfo();info.setServiceName("Meridian-"+localFingerprint().replace(":","" ).substring(0,12));info.setServiceType(SERVICE);info.setPort(PORT);
        registration=new NsdManager.RegistrationListener(){public void onServiceRegistered(NsdServiceInfo i){setStatus("advertising");}public void onRegistrationFailed(NsdServiceInfo i,int e){setStatus("advertise-failed:"+e);}public void onServiceUnregistered(NsdServiceInfo i){}public void onUnregistrationFailed(NsdServiceInfo i,int e){Log.w(TAG,"unregister failed:"+e);}};
        nsd.registerService(info,NsdManager.PROTOCOL_DNS_SD,registration);
    }
    private void discover() {
        discovery = new NsdManager.DiscoveryListener() {
            @Override public void onDiscoveryStarted(String type) { }
            @Override public void onStartDiscoveryFailed(String type, int error) { setStatus("discovery-failed:" + error); }
            @Override public void onDiscoveryStopped(String type) { }
            @Override public void onStopDiscoveryFailed(String type, int error) { }
            @Override public void onServiceFound(NsdServiceInfo service) {
                if (!SERVICE.equals(service.getServiceType())) return;
                try {
                    String ownName = "Meridian-" + localFingerprint().replace(":", "").substring(0, 12);
                    if (ownName.equals(service.getServiceName())) return;
                } catch (Exception e) { setStatus("identity-error"); return; }
                if (!peerId.isEmpty()) return; // single active peer; don't churn connections
                nsd.resolveService(service, new NsdManager.ResolveListener() {
                    @Override public void onResolveFailed(NsdServiceInfo unresolved, int error) { }
                    @Override public void onServiceResolved(NsdServiceInfo resolved) {
                        final InetAddress address = resolved.getHost();
                        final int port = resolved.getPort();
                        final String key = address + ":" + port;
                        if (address == null || port <= 0 || !connectingCandidates.add(key)) return;
                        try { io.execute(() -> connectCandidate(address, port, key)); }
                        catch (java.util.concurrent.RejectedExecutionException busy) { connectingCandidates.remove(key); }
                    }
                });
            }
            @Override public void onServiceLost(NsdServiceInfo service) {
                if (service.getServiceName().equals(activeServiceName)) {
                    peerId = "";
                    leaderId = "";
                    lastHeartbeat = 0;
                    activeServiceName = "";
                    setStatus("peer-lost");
                }
            }
        };
        nsd.discoverServices(SERVICE, NsdManager.PROTOCOL_DNS_SD, discovery);
    }
    private void connectCandidate(InetAddress address, int port, String key) {
        try {
            if (address == null || port <= 0 || !running.get() || !peerId.isEmpty()) return;
            try (SSLSocket socket = (SSLSocket) tls.getSocketFactory().createSocket()) {
                socket.connect(new java.net.InetSocketAddress(address, port), 5_000);
                socket.setEnabledProtocols(new String[]{"TLSv1.3"});
                socket.setSoTimeout(8_000);
                socket.startHandshake();
                handleSession(socket);
            }
        } catch (Exception e) {
            Log.i(TAG, "Candidate connection failed: " + safe(e));
        } finally {
            connectingCandidates.remove(key);
        }
    }
    private void handleSession(SSLSocket socket) throws Exception {
        if (!sessionActive.compareAndSet(false, true)) throw new IOException("Another peer session is active");
        String remote = "";
        try {

        DataInputStream in=new DataInputStream(new BufferedInputStream(socket.getInputStream()));DataOutputStream out=new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
        String myId=localFingerprint(); writeFrame(out,new JSONObject().put("v",1).put("type","hello").put("id",myId).put("ts",System.currentTimeMillis()).toString());
        JSONObject hello=readFrame(in);if(hello==null||hello.optInt("v")!=1||!"hello".equals(hello.optString("type")))throw new IOException("Invalid hello");remote=hello.optString("id");if(!PeerMeshProtocol.validFingerprint(remote))throw new IOException("Invalid identity");
        /* 3.0.00: the identity is the certificate TLS verified against the pins, never what the hello says */
        String verified=fingerprint((X509Certificate)socket.getSession().getPeerCertificates()[0]);
        if(!PeerMeshProtocol.sameFingerprint(verified,remote))throw new IOException("Hello identity does not match the verified certificate");
        remote=verified.toUpperCase(java.util.Locale.ROOT);
        peerId=remote;activeServiceName="Meridian-"+remote.replace(":","").substring(0,12);lastHeartbeat=System.currentTimeMillis();leaderId=PeerMeshProtocol.electLeader(myId,remote,true);setStatus("connected");
        activeOut=out;
        long sendSeq=0, lastAck=0, lastSend=0;
        socket.setSoTimeout((int)HEARTBEAT_MS);
        while(running.get()&&!socket.isClosed()) {
            try {
                JSONObject msg=readFrame(in);
                if(msg==null)break;
                if(msg.optInt("v")!=1)throw new IOException("Version mismatch");
                if("heartbeat".equals(msg.optString("type"))){
                    long seq=msg.optLong("seq",0);if(!PeerMeshProtocol.validHeartbeatSequence(seq))throw new IOException("Invalid sequence");
                    lastHeartbeat=System.currentTimeMillis();
                    synchronized(writeLock){writeFrame(out,new JSONObject().put("v",1).put("type","ack").put("seq",seq).put("leaseMs",LEASE_MS).toString());}
                } else if("request".equals(msg.optString("type"))){
                    String id=msg.optString("id"), method=msg.optString("method");
                    if(!PeerMeshProtocol.validRpcRequest(msg)) throw new IOException("Malformed RPC request");
                    JSONObject payload=msg.optJSONObject("payload");
                    final JSONObject requestPayload=payload;
                    RequestHandler handler=requestHandler;
                    if(!inboundRpcSlots.tryAcquire()) { sendRpcResponse(out,socket,id,new JSONObject(),"Peer RPC busy"); continue; }
                    try { rpc.execute(()->{
                        JSONObject result; String error="";
                        try { if(handler==null) throw new IOException("RPC method unavailable"); result=handler.handle(method,requestPayload); if(result==null) result=new JSONObject(); }
                        catch(Exception ex){ result=new JSONObject(); error=safe(ex); }
                        try { sendRpcResponse(out,socket,id,result,error); } finally { inboundRpcSlots.release(); }
                    }); } catch(java.util.concurrent.RejectedExecutionException rejected) { inboundRpcSlots.release(); sendRpcResponse(out,socket,id,new JSONObject(),"Core RPC executor busy"); }
                } else if("response".equals(msg.optString("type"))){
                    String id=msg.optString("id"); if(!PeerMeshProtocol.validRpcResponse(msg)) throw new IOException("Malformed RPC response");
                    CompletableFuture<JSONObject> future=pendingRequests.get(id);
                    if(future!=null){ String error=msg.optString("error"); if(error.length()>0) future.completeExceptionally(new IOException(error)); else {JSONObject result=msg.optJSONObject("result"); future.complete(result==null?new JSONObject():result); } }
                } else if("ack".equals(msg.optString("type"))){
                    long seq=msg.optLong("seq",0);if(!PeerMeshProtocol.validAckSequence(seq,sendSeq,lastAck))throw new IOException("Invalid ACK sequence");lastAck=seq;
                } else throw new IOException("Unknown message type");
            } catch(java.net.SocketTimeoutException timeout) {
                if(System.currentTimeMillis()-lastHeartbeat>LEASE_MS)throw new IOException("Peer lease expired");
            }
            if(System.currentTimeMillis()-lastSend>=HEARTBEAT_MS){
                sendSeq++;synchronized(writeLock){if(out==activeOut)writeFrame(out,new JSONObject().put("v",1).put("type","heartbeat").put("seq",sendSeq).put("ts",System.currentTimeMillis()).toString());}lastSend=System.currentTimeMillis();
            }
        }
            } finally {
            sessionActive.set(false);
            activeOut=null;
            if (remote.equals(peerId)) { failPending("Peer session ended"); peerId = ""; leaderId = ""; activeServiceName = ""; setStatus("disconnected"); }
        }
    }
    private void sendRpcResponse(DataOutputStream out, Socket socket, String id, JSONObject result, String error) {
        try {
            JSONObject response=new JSONObject().put("v",1).put("type","response").put("id",id).put("result",result).put("error",error);
            if(PeerMeshProtocol.encodeFrame(response.toString()).length>PeerMeshProtocol.MAX_FRAME_BYTES) throw new IOException("Response exceeds frame limit");
            synchronized(writeLock){ if(out==activeOut && !socket.isClosed()) writeFrame(out,response.toString()); }
        } catch(Exception writeFailure){ Log.w(TAG,"RPC response failed",writeFailure); }
    }
    private void failPending(String reason) { for(CompletableFuture<JSONObject> f:pendingRequests.values()) f.completeExceptionally(new IOException(reason)); pendingRequests.clear(); }
    private void heartbeatTick() {if(!running.get())return;long age=lastHeartbeat==0?Long.MAX_VALUE:System.currentTimeMillis()-lastHeartbeat;if(age>LEASE_MS){if(!peerId.isEmpty()){peerId="";leaderId="";setStatus("lease-expired");}return;}setStatus("connected");}
    private static void writeFrame(DataOutputStream out, String text) throws IOException { PeerMeshProtocol.writeFrame(out, text); }
    private static JSONObject readFrame(DataInputStream in)throws Exception{byte[] b=PeerMeshProtocol.readFrame(in);return b==null?null:new JSONObject(new String(b,StandardCharsets.UTF_8));}
    private void setStatus(String s){status=s;Listener l=listener;if(l!=null)l.onStatus(s,peerId,Math.max(0,LEASE_MS-(System.currentTimeMillis()-lastHeartbeat)));}
    private static String safe(Exception e){String m=e.getMessage();return m==null?e.getClass().getSimpleName():m.replaceAll("[\\r\\n]"," ");}
    @Override public synchronized void close(){stop();}
    /** the approved peer fingerprints, for the owner to see and revoke */
    public java.util.List<String> approvedFingerprints() { synchronized (pins) { java.util.List<String> l = new java.util.ArrayList<>(pins); Collections.sort(l); return l; } }
    public synchronized void stop(){if(!running.getAndSet(false))return;failPending("Peer mesh stopped");activeOut=null;try{if(discovery!=null)nsd.stopServiceDiscovery(discovery);}catch(Exception ignored){}try{if(registration!=null)nsd.unregisterService(registration);}catch(Exception ignored){}try{if(server!=null)server.close();}catch(Exception ignored){}server=null;try{if(multicastLock!=null&&multicastLock.isHeld())multicastLock.release();}catch(Exception ignored){}try{if(heartbeatTask!=null)heartbeatTask.cancel(true);}catch(Exception ignored){}peerId="";leaderId="";lastHeartbeat=0;setStatus("stopped");}
}
