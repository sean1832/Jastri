/** Visit of one key that is under way. */
interface Visit {
    readonly key: string;
    readonly nextKeys: readonly string[];
    /** Number of next keys that were visited. */
    visitedCount: number;
}

/**
 * Keys in groups, each group after the ones that it uses. Keys that use each other in a circle share a group.
 *
 * @param usedKeys - Keys that each key uses. One that is not in the map itself is left out.
 * @returns Groups. All have one key when there is no circle.
 */
export function groupKeys(usedKeys: ReadonlyMap<string, ReadonlySet<string>>): readonly (readonly string[])[] {
    // Tarjan's algorithm, https://en.wikipedia.org/wiki/Tarjan%27s_strongly_connected_components_algorithm
    const indexes = new Map<string, number>(); // order of the first visit
    const lowIndexes = new Map<string, number>(); // the first visited key that a key leads back to
    const openKeys: string[] = []; // visited, without a group yet
    const openSet = new Set<string>();
    const visits: Visit[] = []; // in place of recursion, which a long chain would overflow
    const groups: string[][] = [];

    function startVisit(key: string): void {
        const index = indexes.size;
        indexes.set(key, index);
        lowIndexes.set(key, index);
        openKeys.push(key);
        openSet.add(key);
        const nextKeys = [...(usedKeys.get(key) ?? [])].filter((next) => usedKeys.has(next));
        visits.push({ key, nextKeys, visitedCount: 0 });
    }

    function lowerIndex(key: string, index = Infinity): void {
        lowIndexes.set(key, Math.min(lowIndexes.get(key) ?? Infinity, index));
    }

    function visitNext(visit: Visit): void {
        const next = visit.nextKeys[visit.visitedCount];
        visit.visitedCount += 1;
        if (!indexes.has(next)) {
            startVisit(next);
        } else if (openSet.has(next)) {
            lowerIndex(visit.key, indexes.get(next));
        }
    }

    function endVisit(key: string): void {
        visits.pop();
        const outer = visits.at(-1);
        if (outer !== undefined) {
            lowerIndex(outer.key, lowIndexes.get(key));
        }
        if (lowIndexes.get(key) !== indexes.get(key)) {
            return; // part of a circle that started earlier
        }
        const group = openKeys.splice(openKeys.lastIndexOf(key));
        for (const grouped of group) {
            openSet.delete(grouped);
        }
        groups.push(group);
    }

    for (const key of usedKeys.keys()) {
        if (!indexes.has(key)) {
            startVisit(key);
        }
        for (let visit = visits.at(-1); visit !== undefined; visit = visits.at(-1)) {
            if (visit.visitedCount < visit.nextKeys.length) {
                visitNext(visit);
            } else {
                endVisit(visit.key);
            }
        }
    }
    return groups;
}
