package kitsune;

import burp.api.montoya.core.HighlightColor;

public final class ColorMapperTest {
    private static int checks = 0;

    private ColorMapperTest() {}

    private static void check(String raw, HighlightColor expected) {
        checks++;
        HighlightColor actual = ColorMapper.fromHeaderValue(raw);
        if (actual != expected) {
            throw new AssertionError("fromHeaderValue(" + quote(raw) + ") = " + actual + ", expected " + expected);
        }
    }

    private static String quote(String value) {
        return value == null ? "null" : "\"" + value + "\"";
    }

    public static void main(String[] args) {
        // Named colors (as sent by the browser extension and original PwnFox).
        check("red", HighlightColor.RED);
        check("orange", HighlightColor.ORANGE);
        check("yellow", HighlightColor.YELLOW);
        check("green", HighlightColor.GREEN);
        check("cyan", HighlightColor.CYAN);
        check("turquoise", HighlightColor.CYAN);
        check("blue", HighlightColor.BLUE);
        check("pink", HighlightColor.PINK);
        check("magenta", HighlightColor.MAGENTA);
        check("purple", HighlightColor.MAGENTA);
        check("gray", HighlightColor.GRAY);
        check("grey", HighlightColor.GRAY);

        // Case, whitespace, quoting.
        check("  RED  ", HighlightColor.RED);
        check("\"Blue\"", HighlightColor.BLUE);
        check("'green'", HighlightColor.GREEN);

        // Hex values map to the nearest Burp highlight color.
        check("#ff0000", HighlightColor.RED);
        check("#00ffff", HighlightColor.CYAN);
        check("#0000ff", HighlightColor.BLUE);
        check("#ffff00", HighlightColor.YELLOW);
        check("#ffa500", HighlightColor.ORANGE);
        check("#00ff00", HighlightColor.GREEN);
        check("#ffc0cb", HighlightColor.PINK);
        check("#800080", HighlightColor.MAGENTA);
        check("#808080", HighlightColor.GRAY);
        check("ff0000", HighlightColor.RED);

        // Unknown / empty values are ignored.
        check(null, null);
        check("", null);
        check("   ", null);
        check("chartreuse", null);
        check("#12", null);
        check("#gggggg", null);

        System.out.println("ColorMapperTest: " + checks + " checks passed");
    }
}
