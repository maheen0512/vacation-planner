# vacation-planner
A group vacation planner that resolves the "too many cooks" problem — instead of averaging votes, it finds the destination with the least overall dissatisfaction using fairness-weighted scoring, hard deal-breaker filtering, and tie-breaking logic. Built with React.

Here's what you can find in the website:

Create trips and add multiple travelers with full profiles (budget in DHS, dates, climate, travel style, flight limits, activity rankings, and deal breakers)

Anonymous rating system — each traveler rates 10 real destinations across 9 dimensions (interest, affordability, food, activities, shopping, beaches, nightlife, family-friendly, scenic value)

Consensus engine that calculates a composite score using average preferences, budget compatibility, date overlap, weather match, travel time, activity fit, satisfaction ratio, and a penalty for strong dislikes — finding the destination with the least overall dissatisfaction

Deal breaker filtering automatically removes destinations that violate anyone's hard constraints

Compromise meter showing each traveler's satisfaction percentage with the chosen destination

Conflict insights explaining why the winner was chosen and who compromised the most

Destination leaderboard ranked by consensus score with budget, weather, activity, and travel fit breakdowns

"What If?" mode — adjust budget ±50%, trip duration ±5 days, or exclude destinations and see rankings update instantly

Fairness Mode — boosts preferences for travelers who've had to compromise more in past trips

AI itinerary generator — creates a personalized day-by-day plan for the winning destination

Date overlap detection — automatically finds the travel window that works for everyone

All prices in DHS (AED)
