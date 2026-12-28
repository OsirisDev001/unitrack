package by.tomashevich.apkinstaller;

import java.util.Locale;

/** Вычисления по абсолютному времени, в том числе после сна телефона. */
final class LessonClock {
    static final long MIN = 60_000L, LEAD = 15 * MIN;
    enum Phase { BEFORE, BETWEEN, CLASS, BREAK, FINAL }

    final Phase phase;
    final long target, change;
    final String room;

    private LessonClock(Phase phase, long target, long change, String room) {
        this.phase = phase;
        this.target = target;
        this.change = change;
        this.room = room;
    }

    static LessonClock before(long now, long start, String room, long previousEnd, String previousRoom) {
        if (previousEnd > 0 && previousEnd <= now && start - previousEnd <= LEAD) {
            String destination = room.equalsIgnoreCase(previousRoom) ? "" : shortRoom(room);
            return new LessonClock(Phase.BETWEEN, start, start, destination);
        }
        return new LessonClock(Phase.BEFORE, start, start, shortRoom(room));
    }

    static LessonClock during(long now, long start, long end, long pause, long resume,
                          String room, long following, String nextRoom) {
        if (start < pause && pause < resume && resume < end) {
            if (now < pause) return new LessonClock(Phase.CLASS, end, pause, "");
            if (now < resume) return new LessonClock(Phase.BREAK, resume, resume, "");
        }
        if (now < end - 5 * MIN) return new LessonClock(Phase.CLASS, end, end - 5 * MIN, "");
        boolean move = following >= end && following - end <= LEAD && !room.equalsIgnoreCase(nextRoom);
        return new LessonClock(Phase.FINAL, end, end, move ? shortRoom(nextRoom) : "");
    }

    private static String shortRoom(String value) {
        return value.matches("[0-9][0-9А-Яа-яA-Za-z-]{0,4}") ? value : "";
    }

    String label(long now) {
        long left = Math.max(0, target - now);
        if (phase == Phase.BEFORE) {
            return (room.isEmpty() ? "" : "№" + room + " · ") + ((left + MIN - 1) / MIN) + " мин";
        }
        long s = (left + 999) / 1000;
        String time = s >= 3600
            ? String.format(Locale.ROOT, "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
            : String.format(Locale.ROOT, "%02d:%02d", s / 60, s % 60);
        return room.isEmpty() ? time : time + " → " + room;
    }

    long nextTick(long now) {
        long interval = phase == Phase.BEFORE ? MIN : 1000;
        return Math.min(change, now + 1 + Math.max(0, target - now - 1) % interval);
    }
}
