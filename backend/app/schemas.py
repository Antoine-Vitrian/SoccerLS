import base64
import io
import re
from typing import Literal
from uuid import uuid4
import unicodedata

from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, ValidationInfo, field_validator, model_validator

from .constants import FORMATIONS, POSITIONS


def country_key(value):
    return ''.join(c for c in unicodedata.normalize('NFD', value.strip().casefold()) if not unicodedata.combining(c))


class Player(BaseModel):
    id: str = Field(default_factory=lambda: uuid4().hex, min_length=1, max_length=64)
    name: str = Field(min_length=2, max_length=70)
    number: int = Field(ge=1, le=99)
    age: int = Field(ge=15, le=50)
    position: str
    ability: int = Field(ge=1, le=99)
    captain: bool = False
    penalty_order: int = Field(default=0, ge=0, le=3)
    free_kick_taker: bool = False
    corner_taker: bool = False
    foot: Literal["Direito", "Esquerdo", "Ambos"] = "Direito"
    nationality: str = Field(default="Brasil", min_length=2, max_length=50)
    source_team_id: int | None = Field(default=None, gt=0)

    @field_validator("name", "nationality")
    @classmethod
    def clean_text(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Informe pelo menos dois caracteres.")
        return value

    @field_validator("position")
    @classmethod
    def position_valid(cls, value):
        if value not in POSITIONS:
            raise ValueError("Posição inválida.")
        return value


class Kit(BaseModel):
    design: Literal['plain', 'stripes', 'hoops', 'sash', 'half', 'quarters', 'chest', 'chevron', 'pinstripes', 'sleeves'] = 'plain'
    primary: str = Field(pattern=r'^#[0-9a-fA-F]{6}$')
    secondary: str = Field(default='#ffffff', pattern=r'^#[0-9a-fA-F]{6}$')
    accent: str = Field(default='#14213d', pattern=r'^#[0-9a-fA-F]{6}$')


class Team(BaseModel):
    kind: Literal["club", "national"] = "club"
    name: str = Field(min_length=2, max_length=60)
    sigla: str = Field(default="", max_length=4)
    short_name: str = Field(default="", max_length=24)
    city: str = Field(default="", max_length=80)
    country: str = Field(default="Brasil", min_length=2, max_length=60)
    stadium: str = Field(default="", max_length=80)
    coach: str = Field(default="", max_length=70)
    coach_country: str = Field(default="", max_length=60)
    assistant_coach: str = Field(default="", max_length=70)
    assistant_coach_country: str = Field(default="", max_length=60)
    color: str = "#c5f563"
    home_kit: Kit | None = None
    away_kit: Kit | None = None
    gk_kit: Kit | None = None
    logo: str | None = None
    formation: str = "4-3-3"
    mentality: Literal["Equilibrada", "Ofensiva", "Defensiva"] = "Equilibrada"
    attack_strategy: Literal["Equilibrado", "Posse de bola", "Contra-ataque", "Pelas pontas", "Bolas longas"] = "Equilibrado"
    defense_strategy: Literal["Equilibrada", "Pressão alta", "Bloco baixo", "Marcação individual", "Por zona"] = "Equilibrada"
    players: list[Player] = Field(default_factory=list, max_length=50)
    lineup: list[str | None] = Field(default_factory=lambda: [None] * 11, min_length=11, max_length=11)

    @field_validator("name", "country")
    @classmethod
    def clean_name(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Informe pelo menos dois caracteres.")
        return value

    @field_validator("short_name")
    @classmethod
    def clean_short_name(cls, value):
        return (value or "").strip()

    @field_validator("sigla")
    @classmethod
    def clean_sigla(cls, value):
        value = (value or "").strip().upper()
        if not value:
            return ""
        if len(value) < 2 or len(value) > 4 or not re.fullmatch(r"[A-Z]+", value):
            raise ValueError("Sigla deve ter de 2 a 4 letras maiúsculas.")
        return value

    @field_validator("color")
    @classmethod
    def valid_color(cls, value):
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", value):
            raise ValueError("Cor inválida.")
        return value

    @field_validator("formation")
    @classmethod
    def valid_formation(cls, value):
        if value not in FORMATIONS:
            raise ValueError("Formação inválida.")
        return value

    @field_validator("logo")
    @classmethod
    def valid_logo(cls, value):
        if not value:
            return None
        if len(value) > 2_800_000 or not re.match(r"^data:image/(png|jpeg|webp);base64,", value):
            raise ValueError("Use uma imagem PNG, JPEG ou WebP de até 2 MB.")
        try:
            content = base64.b64decode(value.split(",", 1)[1], validate=True)
            if len(content) > 2_000_000:
                raise ValueError()
            with Image.open(io.BytesIO(content)) as img:
                if img.format not in {"PNG", "JPEG", "WEBP"} or max(img.size) > 4096:
                    raise ValueError()
                img.verify()
        except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError):
            raise ValueError("Imagem inválida ou muito grande.")
        return value

    @model_validator(mode="after")
    def roster_valid(self):
        if self.kind == 'national' and len(self.players) > 23:
            raise ValueError('A seleção pode convocar no máximo 23 atletas.')
        if self.kind == 'national' and any(country_key(p.nationality) != country_key(self.country) for p in self.players):
            raise ValueError('Todos os convocados precisam ter a nacionalidade do país da seleção.')
        if self.kind == 'national' and any(not p.source_team_id for p in self.players):
            raise ValueError('Seleções não cadastram jogadores: convoque atletas já registrados em clubes.')
        if self.kind == 'club' and any(p.source_team_id for p in self.players):
            raise ValueError('A convocação de atletas de outras equipes está disponível para seleções.')
        ids = [p.id for p in self.players]
        if len(set(ids)) != len(ids):
            raise ValueError("Há jogadores duplicados no elenco.")
        numbers = [p.number for p in self.players]
        if len(set(numbers)) != len(numbers):
            raise ValueError("Cada jogador deve ter um número de camisa diferente.")
        if sum(p.captain for p in self.players) > 1:
            raise ValueError("Escolha apenas um capitão por time.")
        orders = [p.penalty_order for p in self.players if p.penalty_order]
        if len(orders) != len(set(orders)):
            raise ValueError("Cada prioridade de pênalti deve pertencer a um jogador.")
        if sum(p.free_kick_taker for p in self.players) > 1:
            raise ValueError("Escolha apenas um batedor de falta por time.")
        if sum(p.corner_taker for p in self.players) > 1:
            raise ValueError("Escolha apenas um batedor de escanteio por time.")
        starters = [p for p in self.lineup if p]
        if len(set(starters)) != len(starters) or not set(starters) <= set(ids):
            raise ValueError("A escalação contém jogadores repetidos ou fora do elenco.")
        if self.lineup[0] and next(p for p in self.players if p.id == self.lineup[0]).position != "GOL":
            raise ValueError("Escale um goleiro na posição de goleiro.")
        if any(p.position == "GOL" and p.id in self.lineup[1:] for p in self.players):
            raise ValueError("Goleiros só podem ocupar a posição de goleiro.")
        return self


class CompetitionSettings(BaseModel):
    name: str = Field(min_length=3, max_length=70)
    scope: Literal["Nacional", "Continental", "Internacional"] = "Nacional"
    country: str = Field(default="Brasil", min_length=2, max_length=60)
    continent: str = Field(default="América do Sul", min_length=2, max_length=60)
    primary_color: str = "#638cff"
    secondary_color: str = "#101d53"
    logo: str | None = None
    format: Literal["league", "knockout", "groups_knockout", "league_playoffs"] = "league"
    double_round: bool = True
    knockout_legs: Literal[1, 2] = 1
    final_legs: Literal[1, 2] = 1
    playoff_teams: Literal[2, 4, 8, 16, 32] = 4
    third_place: bool = False
    neutral_venue: bool = False
    final_neutral: bool = False
    group_count: int = Field(default=2, ge=2, le=8)
    advance_per_group: int = Field(default=1, ge=1, le=4)
    yellow_limit: int = Field(default=3, ge=1, le=10)
    red_suspension: int = Field(default=1, ge=1, le=5)
    injuries_enabled: bool = True
    injury_min_rounds: int = Field(default=1, ge=1, le=12)
    injury_max_rounds: int = Field(default=3, ge=1, le=12)

    @field_validator("primary_color", "secondary_color")
    @classmethod
    def colors_valid(cls, value, info: ValidationInfo):
        Team.valid_color(value)
        return "#638cff" if info.field_name == "primary_color" else "#101d53"

    @field_validator("logo")
    @classmethod
    def logo_valid(cls, value):
        return Team.valid_logo(value)

    @field_validator("name", "country", "continent")
    @classmethod
    def clean_text(cls, value):
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Preencha o nome e a região do campeonato.")
        return value

    @model_validator(mode="after")
    def rules_valid(self):
        if self.injury_min_rounds > self.injury_max_rounds:
            raise ValueError("A duração mínima da lesão não pode superar a máxima.")
        return self


class LeagueCreate(CompetitionSettings):
    team_ids: list[int] = Field(min_length=2, max_length=40)
    competition_id: int | None = None

    @model_validator(mode="after")
    def valid_teams(self):
        self.name = self.name.strip()
        if len(self.name) < 3:
            raise ValueError("Dê um nome à liga.")
        if len(set(self.team_ids)) != len(self.team_ids):
            raise ValueError("Não repita times na liga.")
        count = len(self.team_ids)
        if self.format == "knockout" and count & (count - 1):
            raise ValueError("Mata-mata precisa de 2, 4, 8, 16 ou 32 times.")
        if self.format == 'league_playoffs' and self.playoff_teams > count:
            raise ValueError('O número de classificados aos playoffs não pode superar o de participantes.')
        if self.format == "groups_knockout":
            if count % self.group_count or count // self.group_count < 2:
                raise ValueError("Distribua os times igualmente em grupos com ao menos dois clubes.")
            if self.advance_per_group >= count // self.group_count:
                raise ValueError("Ao menos um time deve ser eliminado em cada grupo.")
            qualified = self.group_count * self.advance_per_group
            if qualified & (qualified - 1):
                raise ValueError("O total de classificados deve ser 2, 4, 8, 16 ou 32.")
        return self


class StartMatch(BaseModel):
    lineups: dict[str, list[str]] = Field(default_factory=dict)


class Controls(BaseModel):
    action: Literal["pause", "resume", "finish"]


class MatchChanges(BaseModel):
    team_id: int
    expected_minute: int = Field(ge=0)
    formation: str
    mentality: Literal['Equilibrada', 'Ofensiva', 'Defensiva'] = 'Equilibrada'
    attack_strategy: Literal['Equilibrado', 'Posse de bola', 'Contra-ataque', 'Pelas pontas', 'Bolas longas'] = 'Equilibrado'
    defense_strategy: Literal['Equilibrada', 'Pressão alta', 'Bloco baixo', 'Marcação individual', 'Por zona'] = 'Equilibrada'
    lineup: list[str | None] = Field(min_length=11, max_length=11)
    manual_control: bool = True

    @field_validator('formation')
    @classmethod
    def valid_formation(cls, value):
        return Team.valid_formation(value)


class ConfirmDelete(BaseModel):
    confirm_name: str = Field(min_length=1, max_length=70)
