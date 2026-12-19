public class Pricing {
    /** the price in cents after a discount code: SUMMER takes 15 %, VIP 30 %, anything else nothing */
    public static int discounted(int cents, String code) {
        int pct = "SUMMER".equals(code) ? 15 : "VIP".equals(code) ? 30 : 0;
        return cents - cents * pct / 100;
    }
}
