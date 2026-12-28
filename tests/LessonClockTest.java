package by.tomashevich.apkinstaller;

import static by.tomashevich.apkinstaller.LessonClock.*;

public final class LessonClockTest {
    private static final long START = 1_800_000_000_000L, END = START + 85 * MIN;

    private static LessonClock lesson(long now) {
        return LessonClock.during(now, START, END, START + 40 * MIN, START + 45 * MIN,
            "418", END + 15 * MIN, "305");
    }

    public static void main(String[] args) {
        long before = START - 12 * MIN + 1;
        LessonClock first = LessonClock.before(before, START, "418", 0, "");
        assert first.label(before).equals("№418 · 12 мин");
        assert first.nextTick(before) == START - 11 * MIN;
        long gap = START - 10 * MIN;
        LessonClock between = LessonClock.before(gap, START, "305", gap, "418");
        assert between.phase == Phase.BETWEEN;
        assert between.label(gap + 1000).equals("09:59 → 305");
        assert between.nextTick(gap) == gap + 1000;
        assert between.change == START;
        assert LessonClock.before(gap, START, "418", gap, "418").label(gap).equals("10:00");
        assert LessonClock.before(gap, START, "", gap, "418").label(gap).equals("10:00");
        assert LessonClock.before(gap, START, "305", START - 15 * MIN, "418").phase == Phase.BETWEEN;
        assert LessonClock.before(gap, START, "305", START - 16 * MIN, "418").phase == Phase.BEFORE;
        assert lesson(START).phase == Phase.CLASS;
        assert lesson(START).label(START).equals("1:25:00");
        long pause = START + 40 * MIN;
        assert lesson(pause).phase == Phase.BREAK;
        assert lesson(pause).label(pause + 1000).equals("04:59");
        long resume = pause + 5 * MIN;
        assert lesson(resume).label(resume).equals("40:00");
        long last = END - 231_000;
        assert lesson(last).phase == Phase.FINAL;
        assert lesson(last).label(last).equals("03:51 → 305");
        assert lesson(last).nextTick(last + 23) == last + 1000;
        assert lesson(END - 1).nextTick(END - 1) == END;
        assert LessonClock.during(last, START, END, 0, 0, "418", END + 16 * MIN, "305").room.isEmpty();
        assert LessonClock.during(last, START, END, 0, 0, "418", END, "418").room.isEmpty();
        assert LessonClock.during(pause, START, END, 0, 0, "418", 0, "").phase == Phase.CLASS;
        // Пропускаем все промежуточные события, как после долгого сна телефона.
        assert lesson(END - 1).label(END - 1).equals("00:01 → 305");
    }
}
