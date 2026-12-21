import { CircleCheck, CircleMinus } from 'lucide-react'
import tactics from '../../shared/tactics.json'
import './tactics.css'

type Selection = { mentality: string; attack_strategy: string; defense_strategy: string }

export default function TacticGuide({ team }: { team: Selection }) {
  const choices = [
    { label: 'Postura', name: team.mentality, profiles: tactics.mentality },
    { label: 'Ataque', name: team.attack_strategy, profiles: tactics.attack },
    { label: 'Defesa', name: team.defense_strategy, profiles: tactics.defense },
  ]
  return (
    <div className="tactic-guide" aria-label="Vantagens e desvantagens das táticas">
      {choices.map(({ label, name, profiles }) => {
        const profile = (
          profiles as Record<string, { summary: string; advantage: string; disadvantage: string }>
        )[name]
        return profile ? (
          <article className="tactic-card" key={label}>
            <div>
              <small>{label}</small>
              <strong>{name}</strong>
            </div>
            <p>{profile.summary}</p>
            <div className="tactic-pro">
              <CircleCheck size={14} />
              <p>
                <b>Vantagem</b>
                {profile.advantage}
              </p>
            </div>
            <div className="tactic-con">
              <CircleMinus size={14} />
              <p>
                <b>Desvantagem</b>
                {profile.disadvantage}
              </p>
            </div>
          </article>
        ) : null
      })}
    </div>
  )
}
