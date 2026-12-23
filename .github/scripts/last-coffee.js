/**
 * When I last had a coffee out, wherever it was: the later of the last Seattle
 * visit (data/coffee-stats.json lastVisitAt) and the last Vida
 * (data/vida-coffees.json lastCoffeeAt). The quiet-week notice and the ledger
 * go by it, and so does PC Health on the site (js/coffee-simple.js has its own
 * copy of the rule, as the browser can't load this one).
 *
 * Returns the Seattle stats with lastVisitAt moved on if Vida was later, or
 * null when there's neither.
 */
function withLastCoffee(seattle, vida) {
    const vidaAt = Date.parse(vida && vida.lastCoffeeAt);
    if (!Number.isFinite(vidaAt)) return seattle;
    const seattleAt = Date.parse(seattle && seattle.lastVisitAt);
    return seattleAt >= vidaAt ? seattle : { ...seattle, lastVisitAt: vida.lastCoffeeAt };
}

module.exports = { withLastCoffee };
