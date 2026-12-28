"""Training exercises for each finding. Edit freely: plain text only."""

DRILLS = {
    "line_gap": [
        dict(name="Back four on a string", minutes=15, players="4 defenders, 6 passers", area="40 x 25 m",
             setup="Six players pass the ball along a line in front of the back four. No shooting.",
             run="The four slide together as the ball moves. Coach shouts 'freeze' and checks the distances.",
             points=["No more than 8 to 10 m between neighbours", "Nearest defender steps out, the other three tuck in",
                     "Move while the ball travels, not after it arrives"],
             harder="Passers may play through any gap wider than 10 m for a point."),
        dict(name="Protect three gates", minutes=20, players="4 v 6", area="44 x 30 m",
             setup="Three 3 m gates stand behind the back four, one behind each space between defenders.",
             run="Six attackers score by passing through a gate. Defenders win by surviving 45 seconds.",
             points=["Close the inside gap first", "Talk: 'slide', 'hold', 'step'", "Side-on body shape"],
             harder="Allow one attacker to run through the gate to receive."),
    ],
    "block_gap": [
        dict(name="Squeeze the middle", minutes=20, players="8 v 8", area="50 x 44 m, three zones",
             setup="Mark a 12 m middle zone between the defenders and midfielders. Two attackers wait in it.",
             run="Attackers score by finding a player in the zone who turns. Defending team keeps its two lines close.",
             points=["Defence steps up when the ball goes backwards", "Midfield drops when the ball passes them",
                     "Aim for 10 to 12 m between the lines"],
             harder="Let the two attackers move anywhere."),
        dict(name="Up and back together", minutes=12, players="8 defenders and midfielders, 1 server", area="Half pitch",
             setup="Two lines of four without opponents. The coach moves a ball or points.",
             run="Lines push up, drop and slide as one unit for 60 seconds, then rest 60 seconds.",
             points=["One voice leads the line", "Sprint the first three steps when pushing up", "Keep the same spacing"],
             harder="Add three opponents who look for space between the lines."),
    ],
    "free_man": [
        dict(name="Box marking duels", minutes=20, players="5 v 5 and goalkeeper", area="Penalty area plus 10 m",
             setup="Two servers wide with a supply of balls. Five attackers, five defenders inside.",
             run="Servers cross or cut back. Defenders must be within touching distance when the ball is played.",
             points=["See the ball and your player", "Stand goal side", "First contact clears high and wide"],
             harder="Add a sixth attacker arriving late from outside the box."),
        dict(name="Recover and pick up", minutes=15, players="4 v 4 and goalkeeper", area="Half pitch",
             setup="Attackers start level with defenders on the halfway line.",
             run="On the pass, everyone races to the box. Each defender calls a name and marks that player.",
             points=["Run to the goal first, then find a player", "Call early", "Do not watch only the ball"],
             harder="Attackers start 3 m ahead."),
    ],
    "no_pressure": [
        dict(name="Press the first touch", minutes=15, players="4 v 4 plus 2 neutrals", area="25 x 25 m",
             setup="Possession game. The team without the ball presses.",
             run="A point for winning the ball within 5 seconds, or for forcing a pass out of the area.",
             points=["Leave as the ball travels", "Curve the run to block one side", "Slow down at arm's length"],
             harder="Remove one neutral player."),
        dict(name="Who goes, who covers", minutes=20, players="7 v 7", area="60 x 40 m",
             setup="Normal game with small goals.",
             run="Stop play if the player on the ball has 5 m of space for 2 seconds. Restart from there.",
             points=["Nearest player always goes", "Second player covers 5 m behind", "Everyone else moves closer to the ball"],
             harder="A goal within 8 seconds of winning the ball counts double."),
    ],
    "flank": [
        dict(name="Defend the wide 2 v 2", minutes=20, players="Pairs, 2 v 2", area="25 x 18 m by the touchline",
             setup="Full-back and wide midfielder defend against a winger and an overlapping full-back.",
             run="Attackers try to cross or dribble over the end line. Rotate every 4 attacks.",
             points=["Winger tracks back early", "Show the attacker down the line", "Pass on runners with a clear call"],
             harder="Start the attack with a switch of play."),
        dict(name="Shift across", minutes=15, players="8 v 8", area="Half pitch, full width",
             setup="Attackers move the ball from side to side before entering the last 25 m.",
             run="The defending block must have four players on the ball side before the ball enters.",
             points=["Far full-back tucks in", "Nearest midfielder doubles up", "Slide while the ball travels"],
             harder="Attackers have a maximum of two touches."),
    ],
    "risky_loss": [
        dict(name="Build out safely", minutes=20, players="Goalkeeper and 6 v 4", area="Half pitch",
             setup="Start from the goalkeeper. Score by passing into two mini goals on the halfway line.",
             run="If the four win the ball, they attack the big goal straight away.",
             points=["Open body before receiving", "Always one safe pass behind the ball", "Under pressure: play wide or long, not square"],
             harder="Make it 6 v 5."),
        dict(name="Scan and play", minutes=12, players="Groups of 5", area="15 x 15 m",
             setup="Four on the outside, one in the middle. Outside players hold up fingers.",
             run="The middle player looks over the shoulder, calls the number, receives and plays away from pressure.",
             points=["Look before the ball arrives", "First touch away from the opponent", "Firm passes to the safe foot"],
             harder="Add one live defender."),
    ],
    "isolated": [
        dict(name="Triangle support rondo", minutes=15, players="5 v 2", area="12 x 12 m",
             setup="Five keep the ball, two defend.",
             run="After every pass, the two nearest players move to give an angle. 10 passes is a point.",
             points=["Support left and right, not behind a defender", "Arrive as the ball arrives", "Talk: 'man on', 'time'"],
             harder="Two-touch limit."),
        dict(name="Two options rule", minutes=20, players="7 v 7", area="60 x 40 m",
             setup="Normal game to goals.",
             run="Coach stops play if the player on the ball has fewer than two free passes within 15 m.",
             points=["Nearest midfielder comes short", "One player stretches, one supports", "Move after passing"],
             harder="Goals only count after a one-two."),
    ],
    "slow_react": [
        dict(name="Five-second hunt", minutes=15, players="6 v 6", area="35 x 25 m",
             setup="Possession game. Both teams can score by making 8 passes.",
             run="After losing it, the team has 5 seconds to win it back for two points.",
             points=["Nearest player sprints at the ball at once", "Next two close the short passes", "If not won in 5 seconds, drop into shape"],
             harder="Reduce to 4 seconds."),
        dict(name="Lose it, chase it", minutes=12, players="Waves of 4 v 3", area="40 x 30 m",
             setup="Four attack a goal. The coach plays a second ball to the defenders at any moment.",
             run="Attackers must react and stop the counter before halfway.",
             points=["No arms up, no complaining", "First three steps at full speed", "Force the ball backwards"],
             harder="Defenders score in a full-size goal."),
    ],
    "exposed": [
        dict(name="Guard while we attack", minutes=20, players="8 v 6 and goalkeeper", area="Two thirds of the pitch",
             setup="Eight attack. Two or three opponents stay high, ready to counter.",
             run="When the ball is lost, opponents break. Attackers score double if the counter never crosses halfway.",
             points=["Always keep two defenders and one midfielder behind the ball", "Mark counter-attackers before the ball is lost",
                     "Only one full-back goes forward at a time"],
             harder="Opponents keep three players high."),
        dict(name="Delay the counter", minutes=15, players="2 v 3 then recovery runs", area="Half pitch",
             setup="Three attackers run at two defenders. Three more defenders chase from 10 m behind.",
             run="The two slow the attack until help arrives.",
             points=["Drop off, do not dive in", "Protect the middle", "Recovering players run to the goal, not the ball"],
             harder="Chasing defenders start 15 m behind."),
    ],
}


def plan(findings, sessions=3):
    """Three sessions built around the most important findings."""
    keys = [f["key"] for f in findings][:sessions]
    picks = [(k, d) for n in (0, 1) for k in keys for d in DRILLS[k][n:n + 1]]
    out = []
    for i in range(sessions):
        mine = picks[i::sessions] if len(keys) >= sessions else picks[i:i + 1] if i < len(picks) else []
        if mine:
            out.append(dict(title=f"Session {i + 1}", items=[dict(d, finding=k) for k, d in mine]))
    return out
