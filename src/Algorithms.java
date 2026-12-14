import java.util.*;

/** Greedy scheduling module working on real booking data. */
class Algorithms {
    static final String RULE = "Transport licence tests are held in the morning only (09:00-12:00).";

    static boolean allowed(int slotIdx, String license) {
        return !"Transport".equals(license) || slotIdx <= 3;
    }

    // ---------------------------------------------------------------- scenario
    static class Candidate {
        int id; String name, license, preferred;
        Candidate(int id, String name, String license, String preferred) { this.id = id; this.name = name; this.license = license; this.preferred = preferred; }
        int prefIdx() { return DataStore.SLOTS.indexOf(preferred); }
        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id); m.put("name", name); m.put("licenseType", license); m.put("preferred", preferred);
            return m;
        }
    }

    static class Scenario {
        String rto, date; List<Candidate> people = new ArrayList<>(); int[] free;
        Map<String, Object> info() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("source", "live");
            m.put("note", people.isEmpty()
                    ? "No waiting applicants for this centre and date."
                    : "Showing waiting applicants for this centre and date.");
            m.put("rto", rto); m.put("date", date);
            m.put("applicants", people.stream().map(Candidate::toMap).toList());
            m.put("slots", slotTable(free));
            m.put("rule", RULE);
            return m;
        }
    }

    static List<Map<String, Object>> slotTable(int[] free) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (int i = 0; i < free.length; i++) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("time", DataStore.SLOTS.get(i)); m.put("free", free[i]); m.put("booked", DataStore.CAPACITY - free[i]);
            out.add(m);
        }
        return out;
    }

    static Scenario scenario(DataStore s, String rto, String date) {
        return scenario(s, rto, date, null);
    }

    static Scenario scenario(DataStore s, String rto, String date, Integer applicantId) {
        Scenario sc = new Scenario();
        if (applicantId != null) {
            Applicant target = s.find(applicantId);
            if (target == null || !"WAITING".equals(target.status))
                throw new ApiException(404, "Selected waiting applicant not found.");
            sc.rto = target.rto;
            sc.date = target.date;
            sc.people.add(new Candidate(target.id, target.name, target.licenseType, target.time));
            sc.free = s.freeCapacity(sc.rto, sc.date);
            return sc;
        }
        DataStore.checkRto(rto);
        DataStore.parseDate(date);
        sc.rto = rto; sc.date = date;
        for (Applicant a : s.waitingApplicants())
            if (a.rto.equals(rto) && a.date.equals(date)) sc.people.add(new Candidate(a.id, a.name, a.licenseType, a.time));
        sc.free = s.freeCapacity(rto, date);
        return sc;
    }

    // ---------------------------------------------------------------- greedy
    /** Greedy: for each applicant in queue order, take the free allowed slot closest to the preferred time. */
    static Map<String, Object> greedy(Scenario sc) {
        int[] free = sc.free.clone();
        List<Map<String, Object>> steps = new ArrayList<>();
        int placed = 0;
        int stepNo = 1;
        for (Candidate c : sc.people) {
            int[] before = free.clone();
            int best = -1;
            int bestDist = Integer.MAX_VALUE;
            for (int i = 0; i < free.length; i++) {
                if (free[i] <= 0 || !allowed(i, c.license)) continue;
                int dist = Math.abs(i - c.prefIdx());
                if (best < 0 || dist < bestDist) { best = i; bestDist = dist; }
            }
            List<Map<String, Object>> evaluated = new ArrayList<>();
            for (int i = 0; i < free.length; i++) {
                Map<String, Object> ev = new LinkedHashMap<>();
                ev.put("time", DataStore.SLOTS.get(i));
                ev.put("free", before[i]);
                ev.put("distance", Math.abs(i - c.prefIdx()));
                String st;
                if (i == best) st = "CHOSEN";
                else if (!allowed(i, c.license)) st = "RESTRICTED";
                else if (before[i] <= 0) st = "FULL";
                else st = "ELIGIBLE";
                ev.put("status", st);
                evaluated.add(ev);
            }
            Map<String, Object> st = new LinkedHashMap<>(c.toMap());
            st.put("step", stepNo++);
            st.put("freeBefore", slotTable(before));
            st.put("evaluated", evaluated);
            if (best >= 0) {
                free[best]--;
                placed++;
                String chosenTime = DataStore.SLOTS.get(best);
                st.put("assigned", chosenTime);
                st.put("distance", bestDist);
                st.put("reason", "Picked " + chosenTime + " because it is the closest available allowed slot ("
                        + (bestDist == 0 ? "exact requested time" : bestDist + " slot(s) away from " + c.preferred) + ").");
            } else {
                st.put("assigned", null);
                st.put("distance", null);
                st.put("reason", "Transport".equals(c.license)
                        ? "No slot assigned — Transport tests require morning slots (09:00–12:00), and all morning slots are full."
                        : "No slot assigned — all time slots are full.");
            }
            st.put("freeAfter", slotTable(free));
            steps.add(st);
        }
        Map<String, Object> out = new LinkedHashMap<>(sc.info());
        out.put("algorithm", "greedy");
        out.put("steps", steps);
        out.put("placed", placed);
        out.put("total", sc.people.size());
        out.put("freeAfter", slotTable(free));
        out.put("explanation", "Assigns each waiting applicant one by one to the nearest available allowed time slot without changing earlier choices."
                + (placed < sc.people.size() ? " Some applicants could not be assigned because no allowed free slots remained." : ""));
        return out;
    }

    /** Greedy result as applicant id -> time (only for assigned applicants in live scenarios). */
    static Map<Integer, String> allocation(Map<String, Object> gr) {
        Map<Integer, String> m = new LinkedHashMap<>();
        @SuppressWarnings("unchecked") List<Map<String, Object>> steps = (List<Map<String, Object>>) gr.get("steps");
        for (Map<String, Object> st : steps) {
            String assigned = (String) st.get("assigned");
            if (assigned != null) m.put((Integer) st.get("id"), assigned);
        }
        return m;
    }

    // ---------------------------------------------------------------- booking suggestions (greedy + graph BFS)
    /** When a slot is full: nearest free slot at the same centre (greedy), then nearby centres found with BFS. */
    static List<Map<String, Object>> suggest(DataStore s, String rto, String date, String time, String license) {
        List<Map<String, Object>> out = new ArrayList<>();
        int pref = DataStore.SLOTS.indexOf(time);
        RtoGraph.Bfs bfs = s.graph.bfs(rto);
        for (String centre : bfs.order) {
            int[] free = s.freeCapacity(centre, date);
            List<Integer> cand = new ArrayList<>();
            for (int i = 0; i < free.length; i++) if (free[i] > 0 && allowed(i, license) && !(centre.equals(rto) && i == pref)) cand.add(i);
            cand.sort(Comparator.comparingInt((Integer i) -> Math.abs(i - pref)).thenComparingInt(i -> i));
            int take = centre.equals(rto) ? 2 : 1;
            for (int k = 0; k < Math.min(take, cand.size()); k++) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("rto", centre); m.put("date", date); m.put("time", DataStore.SLOTS.get(cand.get(k)));
                m.put("free", free[cand.get(k)]); m.put("hops", bfs.distance.get(centre));
                m.put("reason", centre.equals(rto) ? "Nearest free slot at the same centre" : "Free slot at nearby centre (" + bfs.distance.get(centre) + " centre(s) away)");
                out.add(m);
            }
            if (out.size() >= 4) break;
        }
        return out;
    }

    // ---------------------------------------------------------------- smart slot recommendations (Greedy + Graph BFS)
    /** Ranks open allowed slots across the preferred centre and nearby centres (via BFS) using a greedy match score. */
    static Map<String, Object> recommend(DataStore s, String rto, String date, String time, String license) {
        DataStore.checkRto(rto);
        DataStore.parseDate(date);
        DataStore.checkTime(time);
        DataStore.checkLicense(license);

        int pref = DataStore.SLOTS.indexOf(time);
        RtoGraph.Bfs bfs = s.graph.bfs(rto);
        List<Map<String, Object>> candidates = new ArrayList<>();

        for (String centre : bfs.order) {
            int hops = bfs.distance.get(centre);
            int[] free = s.freeCapacity(centre, date);
            for (int i = 0; i < free.length; i++) {
                if (free[i] <= 0 || !allowed(i, license)) continue;
                int timeDiff = Math.abs(i - pref);
                int booked = DataStore.CAPACITY - free[i];
                // Greedy composite score (0-100): prefers more free seats, closer centre (BFS), and closer time
                int score = Math.max(10, Math.min(100, 100 - (booked * 15) - (hops * 14) - (timeDiff * 6)));
                String crowd = booked == 0 ? "Low Crowd" : booked == 1 ? "Moderate" : "Almost Full";
                String reason;
                if (hops == 0 && timeDiff == 0) reason = "Exact requested slot at your preferred centre (" + free[i] + " open)";
                else if (hops == 0) reason = "Same centre · " + timeDiff + " slot(s) from requested time (" + crowd + ")";
                else reason = "Nearby centre (" + hops + " centre" + (hops == 1 ? "" : "s") + " away) · " + crowd;

                Map<String, Object> m = new LinkedHashMap<>();
                m.put("rto", centre);
                m.put("date", date);
                m.put("time", DataStore.SLOTS.get(i));
                m.put("free", free[i]);
                m.put("booked", booked);
                m.put("capacity", DataStore.CAPACITY);
                m.put("hops", hops);
                m.put("timeDiff", timeDiff);
                m.put("score", score);
                m.put("crowd", crowd);
                m.put("reason", reason);
                candidates.add(m);
            }
        }

        candidates.sort(Comparator.comparingInt((Map<String, Object> m) -> -(Integer) m.get("score"))
                .thenComparingInt(m -> (Integer) m.get("hops"))
                .thenComparingInt(m -> (Integer) m.get("timeDiff")));

        List<Map<String, Object>> top = candidates.subList(0, Math.min(6, candidates.size()));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rto", rto);
        out.put("date", date);
        out.put("preferredTime", time);
        out.put("licenseType", license);
        out.put("best", top.isEmpty() ? null : top.get(0));
        out.put("recommendations", top);
        out.put("totalOpen", candidates.size());
        return out;
    }
}
