// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/CardRules.java lines 34-34 (validId)
    public static boolean validId(String id) { return id != null && ID.matcher(id).matches(); }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/CardRules.java lines 47-55 (decide)
    /**
     * What an app's put with an explicit id does. existingApp / existingKind: the record already stored under that id,
     * or null when there is none.
     */
    public static Act decide(String caller, String kind, String existingApp, String existingKind) {
        if (existingApp == null) return Act.NEW;
        if (!existingApp.equals(caller) || (existingKind != null && !existingKind.equals(kind))) return Act.REFUSE;
        return Act.UPDATE;
    }

// found: clean-meridian@5cc46d7 apps/core/android/core/src/main/java/com/meridian/core/mind/CardRules.java lines 60-66 (afterOutcome)
    /** What one outcome does to a record's trust (Mind.outcome). */
    public static Kernel.Trust afterOutcome(Kernel.Trust was, double reward, boolean evidence, String scope, boolean otherApp) {
        if (evidence && reward >= 0.999) return "sandbox".equals(scope) ? was.after("measured") : was.after("verify-pass");
        if (evidence && reward <= 0.001) return was.after("verify-fail");
        if (reward >= 0.5 && otherApp) return was.after("confirm");
        return was;
    }
