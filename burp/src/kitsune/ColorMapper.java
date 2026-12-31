package kitsune;

import burp.api.montoya.core.HighlightColor;
import java.util.Locale;

/**
 * Maps the value of X-PwnFox-Color (named colors, PwnFox aliases or #rrggbb)
 * to Burp's HighlightColor enum.
 */
public final class ColorMapper {
    public static final String HEADER_NAME = "X-PwnFox-Color";

    private static final Object[][] NAMED = {
        {"red", HighlightColor.RED},
        {"orange", HighlightColor.ORANGE},
        {"yellow", HighlightColor.YELLOW},
        {"green", HighlightColor.GREEN},
        {"cyan", HighlightColor.CYAN},
        {"turquoise", HighlightColor.CYAN},
        {"blue", HighlightColor.BLUE},
        {"pink", HighlightColor.PINK},
        {"magenta", HighlightColor.MAGENTA},
        {"purple", HighlightColor.MAGENTA},
        {"violet", HighlightColor.MAGENTA},
        {"gray", HighlightColor.GRAY},
        {"grey", HighlightColor.GRAY},
    };

    private static final HighlightColor[] PALETTE_COLORS = {
        HighlightColor.RED,
        HighlightColor.ORANGE,
        HighlightColor.YELLOW,
        HighlightColor.GREEN,
        HighlightColor.CYAN,
        HighlightColor.BLUE,
        HighlightColor.PINK,
        HighlightColor.MAGENTA,
        HighlightColor.GRAY,
    };

    // Saturated reference points used to approximate arbitrary hex colors.
    private static final int[][] PALETTE_RGB = {
        {255, 0, 0},     // red
        {255, 128, 0},   // orange
        {255, 255, 0},   // yellow
        {0, 200, 83},    // green
        {0, 229, 255},   // cyan
        {41, 121, 255},  // blue
        {255, 130, 190}, // pink
        {179, 107, 255}, // magenta
        {128, 128, 128}, // gray
    };

    private ColorMapper() {}

    /**
     * @param raw header value (may be null, quoted, mixed case)
     * @return the matching HighlightColor, or null when the value is unknown
     */
    public static HighlightColor fromHeaderValue(String raw) {
        if (raw == null) return null;

        String value = raw.trim().toLowerCase(Locale.ROOT);
        if (value.length() >= 2) {
            char first = value.charAt(0);
            char last = value.charAt(value.length() - 1);
            if ((first == '"' && last == '"') || (first == '\'' && last == '\'')) {
                value = value.substring(1, value.length() - 1).trim();
            }
        }
        if (value.isEmpty()) return null;

        for (Object[] entry : NAMED) {
            if (entry[0].equals(value)) return (HighlightColor) entry[1];
        }

        if (value.startsWith("#")) {
            int rgb = parseHex(value.substring(1));
            return rgb < 0 ? null : nearest(rgb);
        }

        // Allow bare hex (rrggbb) as well.
        if (value.matches("[0-9a-f]{6}")) {
            int rgb = parseHex(value);
            return rgb < 0 ? null : nearest(rgb);
        }

        return null;
    }

    private static int parseHex(String hex) {
        if (hex.length() == 3) {
            hex = "" + hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
        }
        if (hex.length() != 6) return -1;
        try {
            return Integer.parseInt(hex, 16);
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static HighlightColor nearest(int rgb) {
        int r = (rgb >> 16) & 0xFF;
        int g = (rgb >> 8) & 0xFF;
        int b = rgb & 0xFF;

        int max = Math.max(r, Math.max(g, b));
        int min = Math.min(r, Math.min(g, b));
        if (max - min <= 24) return HighlightColor.GRAY;

        // Normalize brightness so dark saturated colors (e.g. #800080) are
        // compared by hue rather than by distance to gray.
        double scale = 255.0 / max;
        double nr = r * scale;
        double ng = g * scale;
        double nb = b * scale;

        int bestIndex = 0;
        double bestDistance = Double.MAX_VALUE;
        for (int i = 0; i < PALETTE_RGB.length - 1; i++) { // last entry is gray
            double dr = nr - PALETTE_RGB[i][0];
            double dg = ng - PALETTE_RGB[i][1];
            double db = nb - PALETTE_RGB[i][2];
            double distance = dr * dr + dg * dg + db * db;
            if (distance < bestDistance) {
                bestDistance = distance;
                bestIndex = i;
            }
        }
        return PALETTE_COLORS[bestIndex];
    }
}
