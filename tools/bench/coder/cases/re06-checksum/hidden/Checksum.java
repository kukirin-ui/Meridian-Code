public class Checksum {
    public static long of(byte[] data) {
        long a = 1, b = 0;
        for (byte x : data) { a = (a + (x & 0xff)) % 65521; b = (b + a) % 65521; }
        return (b << 16) | a;
    }
    public static void main(String[] args) { System.out.println(of((args.length > 0 ? args[0] : "").getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
}
