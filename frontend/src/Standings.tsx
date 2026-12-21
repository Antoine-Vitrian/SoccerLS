import { Crest } from './components'
import type { League, Team } from './types'

export default function Standings({ league, teams }: { league: League; teams: Team[] }) {
  return (
    <div className="table-scroll">
      <table className="standings">
        <thead>
          <tr>
            <th className="rank-col">#</th>
            <th>Time</th>
            <th className="points-col">PTS</th>
            <th>J</th>
            <th>V</th>
            <th>E</th>
            <th>D</th>
            <th>GP</th>
            <th>GC</th>
            <th>SG</th>
            <th className="form-col">ÚLTIMOS 5</th>
          </tr>
        </thead>
        <tbody>
          {league.standings.map((s, i) => {
            const team = teams.find((t) => t.id === s.team_id)!
            return (
              <tr key={s.team_id} className={i === 0 ? 'leader-row' : ''}>
                <td className="rank-col">{String(i + 1).padStart(2, '0')}</td>
                <td>
                  <a href={`#teams/${team.id}`} className="table-team">
                    <Crest team={team} size={29} />
                    <strong>{team.name}</strong>
                    <span className="team-short">{team.short_name}</span>
                  </a>
                </td>
                <td className="points-col">{s.points}</td>
                {[s.played, s.won, s.drawn, s.lost, s.gf, s.ga, s.gd > 0 ? `+${s.gd}` : s.gd].map(
                  (n, j) => (
                    <td key={j} className={j === 6 && s.gd > 0 ? 'accent' : ''}>
                      {n}
                    </td>
                  ),
                )}
                <td className="form-col">
                  <div className="form-badges">
                    {Array.from({ length: 5 }, (_, j) => (
                      <span
                        key={j}
                        className={`form-badge form-${s.form[j] || 'empty'}`}
                        title={
                          s.form[j] === 'V'
                            ? 'Vitória'
                            : s.form[j] === 'E'
                              ? 'Empate'
                              : s.form[j] === 'D'
                                ? 'Derrota'
                                : 'Ainda não disputado'
                        }
                      >
                        {s.form[j] || '–'}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
