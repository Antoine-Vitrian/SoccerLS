"""One broadcast tempo: finish every action before advancing the match clock."""
from .football_geometry import metres

MIN_SCENE_SECONDS = 1.
MAX_SCENE_SECONDS = 1.
GOAL_SCENE_SECONDS = 1.
PLAY_PACE = .42
RESET_PACE = .27
HOLD_PACE = .24
FINISH_PACE = .51

# Penalty preparation, contact and camera retain their previous timing.
PENALTY_PACES = {'play': .67, 'reset': .44, 'hold': .38, 'finish': .82}


def scene_timing(frame):
    tracking = frame.get('tracking', {})
    penalty = tracking.get('penalty')
    route = tracking.get('path', [])
    paths = tracking.get('player_paths', {})
    durations = []
    for index, action in enumerate(tracking.get('actions', [])):
        kind = action['kind']
        travel = metres(route[index], route[index + 1]) if len(route) > index + 1 else action.get('distance', 0)
        seconds = max(.45, action.get('natural_duration', action.get('duration', 1)))
        if kind in {'pass', 'cross', 'free_kick', 'corner', 'goal_kick', 'kickoff', 'throw_in'}:
            seconds = max(seconds, .3 + travel / (19 if kind in {'cross', 'goal_kick'} else 14))
        elif kind == 'carry':
            seconds = max(seconds, .25 + travel / 4.8)
        elif kind in {'goal', 'shot', 'save'}:
            seconds = max(seconds, .35 + travel / 24)
        # The slowest necessary run determines when the next touch can happen.
        walking = kind in {'center_reset', 'corner_setup', 'goal_kick_setup', 'throw_in_setup'} or tracking.get('reset')
        for path in paths.values():
            if len(path) > index + 1:
                seconds = max(seconds, metres(path[index], path[index + 1]) / (4.2 if walking else 7.2))
        # Compress the broadcast, especially dead time, without removing a touch.
        if kind == 'hold':
            pace = PENALTY_PACES['hold'] if penalty else HOLD_PACE
        elif walking:
            pace = PENALTY_PACES['reset'] if penalty else RESET_PACE
        elif kind in {'goal', 'shot', 'save'}:
            pace = PENALTY_PACES['finish'] if penalty else FINISH_PACE
        else:
            pace = PENALTY_PACES['play'] if penalty else PLAY_PACE
        durations.append(round(max(.35 if penalty else .22, seconds * pace), 3))
    total = max(.7 if penalty else MIN_SCENE_SECONDS, sum(durations))
    if tracking.get('event_type') == 'goal':
        total = max(5.5 if penalty else GOAL_SCENE_SECONDS, total)
    if penalty:
        camera = 4.5 if penalty['stage'] in {'intro', 'setup'} else 3.5 if penalty.get('shootout') else 5.5
        foul = next((i for i, action in enumerate(tracking.get('actions', [])) if action['kind'] == 'foul'), None)
        if not penalty.get('shootout') and foul is not None:
            # Show contact at normal pace, then hold this minute for the full kick.
            contact_total = sum(durations[:foul + 1])
            contact = min(1., contact_total)
            camera_total = sum(durations[foul + 1:])
            durations = [duration * contact / contact_total for duration in durations[:foul + 1]] + [
                duration * camera / camera_total for duration in durations[foul + 1:]
            ]
            total = contact + camera
        total = max(total, camera)
    else:
        # Every regular match minute lasts one second, including goal scenes.
        # Preserve the relative timing of every touch inside that second.
        action_total = sum(durations)
        if action_total:
            durations = [duration / action_total for duration in durations]
        total = 1.
    return durations, round(total, 3)


def time_scene(frame):
    durations, total = scene_timing(frame)
    for action, duration in zip(frame['tracking'].get('actions', []), durations):
        # Retain the source timing so repeated API reads cannot accelerate it again.
        action.setdefault('natural_duration', action.get('duration', 1))
        action['duration'] = duration
    frame['playback_seconds'] = total
