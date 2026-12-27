let lastVisit = 0;

/**
 * Id for a new visit.
 *
 * @returns Id that no other visit has.
 */
export function buildVisit(): number {
    lastVisit += 1;
    return lastVisit;
}
