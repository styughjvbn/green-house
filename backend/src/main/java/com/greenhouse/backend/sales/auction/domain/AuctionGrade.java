package com.greenhouse.backend.sales.auction.domain;

import java.text.Normalizer;
import java.util.Set;
import java.util.regex.Pattern;

public record AuctionGrade(int min, int max, String unit, String label) {
  private static final Set<String> LABELS = Set.of("특상", "특", "상", "중", "하");
  private static final Pattern NUMBER =
      Pattern.compile("([0-9]+)(송이|대)?(?:(~)([0-9]+)?(송이|대)?)?(이상)?");
  private static final int OPEN = Integer.MAX_VALUE;

  public static AuctionGrade parse(String raw) {
    if (raw == null || raw.isBlank()) return null;
    String value = Normalizer.normalize(raw.strip(), Normalizer.Form.NFKC);
    String label = value.replaceAll("^[~–-]|[~–-]$", "").strip();
    if (LABELS.contains(label)) return new AuctionGrade(0, 0, null, label);
    if (value.equals("외대")) return new AuctionGrade(1, 1, "대", null);
    String numeric = value.replaceAll("\\s+", "").replace('–', '~').replace('-', '~');
    var match = NUMBER.matcher(numeric);
    if (!match.matches()) return null;
    try {
      int min = Integer.parseInt(match.group(1));
      String unit = match.group(2) == null ? match.group(5) : match.group(2);
      int max =
          match.group(6) != null
              ? OPEN
              : match.group(4) != null
                  ? Integer.parseInt(match.group(4))
                  : match.group(3) != null ? OPEN : min;
      return min > 0 && max >= min ? new AuctionGrade(min, max, unit, null) : null;
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  public String normalized() {
    if (label != null) return label;
    if (max == OPEN) return min + "~";
    return min == max ? Integer.toString(min) : min + "~" + max;
  }

  public boolean comparable(AuctionGrade other) {
    return other != null && (label != null) == (other.label != null);
  }

  public boolean matches(AuctionGrade other) {
    return comparable(other)
        && (label != null ? label.equals(other.label) : min <= other.max && other.min <= max);
  }

  public boolean strictlyBelow(AuctionGrade other) {
    return other != null && label == null && other.label == null && max < other.min;
  }
}
