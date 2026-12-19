public class MoneyTest {
    public static void main(String[] a) {
        if (Money.percentOf(200, 15) != 30) { System.out.println("percentOf(200, 15) = " + Money.percentOf(200, 15)); System.exit(1); }
        System.out.println("PASS");
    }
}
