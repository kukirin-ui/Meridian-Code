public class ParseTest {
    public static void main(String[] a) {
        if (Parse.toInt("42", 0) != 42) System.exit(1);
        System.out.println("PASS");
    }
}
