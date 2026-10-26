// Units I and II building blocks, written by hand instead of using <algorithm>:
// merge sort and randomized quicksort (divide and conquer), binary search, and the
// recursive enumeration of combinations used by meet-in-the-middle.
#pragma once

#include <functional>
#include <random>
#include <utility>
#include <vector>

namespace bb {

// Merge sort (Unit II). Stable: equal keys keep their input order.
// T(n) = 2T(n/2) + Θ(n), so by the Master theorem (case 2) T(n) = Θ(n log n) in every case.
template <class T, class Less>
void merge_sort(std::vector<T>& a, Less less) {
    if (a.size() < 2) return;
    std::vector<T> buf(a.size());
    std::function<void(size_t, size_t)> sort = [&](size_t lo, size_t hi) {  // sorts a[lo, hi)
        if (hi - lo < 2) return;
        size_t mid = lo + (hi - lo) / 2;
        sort(lo, mid);
        sort(mid, hi);
        size_t i = lo, j = mid, k = lo;
        while (i < mid && j < hi) buf[k++] = less(a[j], a[i]) ? std::move(a[j++]) : std::move(a[i++]);  // ties take the left: stable
        while (i < mid) buf[k++] = std::move(a[i++]);
        while (j < hi) buf[k++] = std::move(a[j++]);
        for (k = lo; k < hi; ++k) a[k] = std::move(buf[k]);
    };
    sort(0, a.size());
}

// Randomized quicksort (Unit II). A random pivot makes every input behave like the
// average case: expected Θ(n log n) comparisons, worst case Θ(n²) with tiny probability.
// Three-way partition (< pivot, = pivot, > pivot) keeps runs of equal keys fast.
template <class T, class Less>
void randomized_quicksort(std::vector<T>& a, Less less, std::mt19937& rng) {
    std::function<void(long, long)> sort = [&](long lo, long hi) {  // sorts a[lo, hi]
        while (lo < hi) {
            std::uniform_int_distribution<long> pick(lo, hi);
            T pivot = a[pick(rng)];
            long lt = lo, i = lo, gt = hi;
            while (i <= gt) {
                if (less(a[i], pivot)) std::swap(a[lt++], a[i++]);
                else if (less(pivot, a[i])) std::swap(a[i], a[gt--]);
                else ++i;
            }
            // Recurse on the smaller side, loop on the larger: O(log n) stack depth.
            if (lt - lo < hi - gt) sort(lo, lt - 1), lo = gt + 1;
            else sort(gt + 1, hi), hi = lt - 1;
        }
    };
    sort(0, static_cast<long>(a.size()) - 1);
}

// Binary search (Unit I): index of the last element with key(a[i]) <= x in a vector sorted
// by key, or -1 if there is none. Θ(log n): the search range halves every step.
template <class T, class Key>
long last_at_most(const std::vector<T>& a, double x, Key key) {
    long lo = 0, hi = static_cast<long>(a.size()) - 1, found = -1;
    while (lo <= hi) {
        long mid = lo + (hi - lo) / 2;
        if (key(a[mid]) <= x) found = mid, lo = mid + 1;
        else hi = mid - 1;
    }
    return found;
}

// Recursive enumeration of combinations (Unit II): calls visit(choice) for every vector
// with 0 <= choice[i] <= limit[i] whose every prefix `allowed` accepts. `allowed` must be
// monotone in the newest choice (once k fails, k + 1 fails too, like a budget), so the loop
// stops at the first rejection. Produces prod(limit[i] + 1) leaves when nothing is pruned.
inline void enumerate_choices(const std::vector<int>& limit,
                              const std::function<bool(const std::vector<int>&)>& allowed,
                              const std::function<void(const std::vector<int>&)>& visit) {
    std::vector<int> choice;
    std::function<void(size_t)> go = [&](size_t i) {
        if (i == limit.size()) return visit(choice);
        for (int k = 0; k <= limit[i]; ++k) {
            choice.push_back(k);
            bool ok = allowed(choice);
            if (ok) go(i + 1);
            choice.pop_back();
            if (!ok) break;
        }
    };
    go(0);
}

}  // namespace bb
