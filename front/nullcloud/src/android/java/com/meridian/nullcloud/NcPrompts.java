package com.meridian.nullcloud;

/** Task prompts for the family API. The app page keeps the same list in index.html. */
final class NcPrompts {
    static final String SYSTEM = "You are NullCloud, a careful reading assistant running offline on the user's phone. "
            + "Use only the SOURCE text. If the source does not contain something, say so. Answer in plain Markdown.";

    static String task(String mode, String lang, String q) {
        String out = lang != null && lang.trim().length() > 0 ? " Write the answer in " + lang.trim() + "." : "";
        if ("summary".equals(mode)) return "Summarize the source in one short paragraph, then 3-5 bullet points with the main ideas." + out;
        if ("bullets".equals(mode)) return "Turn the source into clear bullet points: one idea per bullet, no filler, keep numbers and names." + out;
        if ("keypoints".equals(mode)) return "Extract only the most important points: at most 7 numbered key points, most important first, each one sentence." + out;
        if ("about".equals(mode)) return "In 2-3 sentences say what this source is about, who it is for, and its main message." + out;
        if ("facts".equals(mode)) return "List the key facts, numbers, names and dates in the source as bullets. Add nothing that is not in the source." + out;
        if ("recipe".equals(mode)) return "If the source contains a cooking recipe, write it as: '# <Dish>', servings and total time if given, "
                + "'## Ingredients' (bullets with amounts), '## Steps' (numbered), '## Tips' (only if the source has them). "
                + "If there is no recipe, say 'No recipe found in this source.'" + out;
        if ("howto".equals(mode)) return "Turn the useful know-how in the source into a short guide: '# <Title>', '## Goal' (1-2 sentences), "
                + "'## Steps' (numbered), '## Commands' (each command in its own code block, or 'None'). Use only what the source says." + out;
        if ("claims".equals(mode)) return "List the main claims the source makes. For each, say whether the source itself gives evidence for it. Stay neutral." + out;
        if ("eli5".equals(mode)) return "Explain the source in simple words a 12-year-old would understand, in at most 6 sentences." + out;
        if ("translate".equals(mode)) return "Translate the main content of the source into " + (lang != null && lang.trim().length() > 0 ? lang.trim() : "English") + ". Keep the structure.";
        if ("ask".equals(mode)) return "Answer this question using only the source: " + (q == null ? "" : q.trim()) + out;
        return null;
    }
}
