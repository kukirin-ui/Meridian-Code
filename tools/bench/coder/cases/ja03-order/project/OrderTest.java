public class OrderTest {
    public static void main(String[] a) {
        int t = Order.total(new int[] {5, 10, 20});
        if (t != 35) { System.out.println("total = " + t); System.exit(1); }
        System.out.println("PASS");
    }
}
