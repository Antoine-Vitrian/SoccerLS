import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { normalize } from './competitionUtils'

const codes =
  'AF AL DZ AS AD AO AI AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BA BW BR BN BG BF BI CV KH CM CA KY CF TD CL CN CO KM CG CD CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FO FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MQ MR MU MX MD MC MN ME MS MA MZ MM NA NP NL NC NZ NI NE NG MK NO OM PK PA PG PY PE PH PL PT PR QA RE RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TC UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW'.split(
    ' ',
  )
const names = new Intl.DisplayNames(['pt-BR'], { type: 'region' })
export const countries = [
  ...new Set([
    ...codes.map((c) => names.of(c) || c),
    ...'AQ PS FM MH NR PW TV FK GG JE IM NF MP VI VG CK NU'.split(' ').map((c) => names.of(c) || c),
    'Antártida',
    'Inglaterra',
    'Escócia',
    'País de Gales',
    'Irlanda do Norte',
    'Kosovo',
  ]),
].sort((a, b) => a.localeCompare(b, 'pt-BR'))

const fifaCodes: Record<string, string> = {
  AF: 'AFG', AL: 'ALB', DZ: 'ALG', AS: 'ASA', AD: 'AND', AO: 'ANG', AI: 'AIA', AG: 'ATG',
  AR: 'ARG', AM: 'ARM', AW: 'ARU', AU: 'AUS', AT: 'AUT', AZ: 'AZE', BS: 'BAH', BH: 'BHR',
  BD: 'BAN', BB: 'BRB', BY: 'BLR', BE: 'BEL', BZ: 'BLZ', BJ: 'BEN', BM: 'BER', BT: 'BHU',
  BO: 'BOL', BA: 'BIH', BW: 'BOT', BR: 'BRA', BN: 'BRU', BG: 'BUL', BF: 'BFA', BI: 'BDI',
  CV: 'CPV', KH: 'CAM', CM: 'CMR', CA: 'CAN', KY: 'CAY', CF: 'CTA', TD: 'CHA', CL: 'CHI',
  CN: 'CHN', CO: 'COL', KM: 'COM', CG: 'CGO', CD: 'COD', CR: 'CRC', CI: 'CIV', HR: 'CRO',
  CU: 'CUB', CW: 'CUW', CY: 'CYP', CZ: 'CZE', DK: 'DEN', DJ: 'DJI', DM: 'DMA', DO: 'DOM',
  EC: 'ECU', EG: 'EGY', SV: 'SLV', GQ: 'EQG', ER: 'ERI', EE: 'EST', SZ: 'SWZ', ET: 'ETH',
  FO: 'FRO', FJ: 'FIJ', FI: 'FIN', FR: 'FRA', GF: 'GUF', PF: 'TAH', GA: 'GAB', GM: 'GAM',
  GE: 'GEO', DE: 'GER', GH: 'GHA', GI: 'GIB', GR: 'GRE', GL: 'GRL', GD: 'GRN', GP: 'GLP',
  GU: 'GUM', GT: 'GUA', GN: 'GUI', GW: 'GNB', GY: 'GUY', HT: 'HAI', HN: 'HON', HK: 'HKG',
  HU: 'HUN', IS: 'ISL', IN: 'IND', ID: 'IDN', IR: 'IRN', IQ: 'IRQ', IE: 'IRL', IL: 'ISR',
  IT: 'ITA', JM: 'JAM', JP: 'JPN', JO: 'JOR', KZ: 'KAZ', KE: 'KEN', KI: 'KIR', KP: 'PRK',
  KR: 'KOR', KW: 'KUW', KG: 'KGZ', LA: 'LAO', LV: 'LVA', LB: 'LBN', LS: 'LES', LR: 'LBR',
  LY: 'LBY', LI: 'LIE', LT: 'LTU', LU: 'LUX', MO: 'MAC', MG: 'MAD', MW: 'MWI', MY: 'MAS',
  MV: 'MDV', ML: 'MLI', MT: 'MLT', MQ: 'MTQ', MR: 'MTN', MU: 'MRI', MX: 'MEX', MD: 'MDA',
  MC: 'MON', MN: 'MNG', ME: 'MNE', MS: 'MSR', MA: 'MAR', MZ: 'MOZ', MM: 'MYA', NA: 'NAM',
  NP: 'NEP', NL: 'NED', NC: 'NCL', NZ: 'NZL', NI: 'NCA', NE: 'NIG', NG: 'NGA', MK: 'MKD',
  NO: 'NOR', OM: 'OMA', PK: 'PAK', PA: 'PAN', PG: 'PNG', PY: 'PAR', PE: 'PER', PH: 'PHI',
  PL: 'POL', PT: 'POR', PR: 'PUR', QA: 'QAT', RE: 'REU', RO: 'ROU', RU: 'RUS', RW: 'RWA',
  KN: 'SKN', LC: 'LCA', VC: 'VIN', WS: 'SAM', SM: 'SMR', ST: 'STP', SA: 'KSA', SN: 'SEN',
  RS: 'SRB', SC: 'SEY', SL: 'SLE', SG: 'SIN', SK: 'SVK', SI: 'SVN', SB: 'SOL', SO: 'SOM',
  ZA: 'RSA', SS: 'SSD', ES: 'ESP', LK: 'SRI', SD: 'SDN', SR: 'SUR', SE: 'SWE', CH: 'SUI',
  SY: 'SYR', TW: 'TPE', TJ: 'TJK', TZ: 'TAN', TH: 'THA', TL: 'TLS', TG: 'TOG', TO: 'TGA',
  TT: 'TRI', TN: 'TUN', TR: 'TUR', TM: 'TKM', TC: 'TCA', UG: 'UGA', UA: 'UKR', AE: 'UAE',
  GB: 'GBR', US: 'USA', UY: 'URU', UZ: 'UZB', VU: 'VAN', VA: 'VAT', VE: 'VEN', VN: 'VIE',
  YE: 'YEM', ZM: 'ZAM', ZW: 'ZIM', AQ: 'ATA', PS: 'PLE', FM: 'FSM', MH: 'MHL', NR: 'NRU',
  PW: 'PLW', TV: 'TUV', FK: 'FLK', GG: 'GGY', JE: 'JEY', IM: 'IMN', NF: 'NFK', MP: 'NMI',
  VI: 'VIR', VG: 'VGB', CK: 'COK', NU: 'NIU',
}
const countryCodes = new Map<string, string>([
  ...Object.entries(fifaCodes).map(([iso, fifa]) => [normalize(names.of(iso) || iso), fifa] as const),
  [normalize('Inglaterra'), 'ENG'],
  [normalize('Escócia'), 'SCO'],
  [normalize('País de Gales'), 'WAL'],
  [normalize('Irlanda do Norte'), 'NIR'],
  [normalize('Kosovo'), 'KOS'],
  [normalize('Holanda'), 'NED'],
  [normalize('Netherlands'), 'NED'],
  [normalize('Holland'), 'NED'],
  [normalize('Brazil'), 'BRA'],
  [normalize('Germany'), 'GER'],
  [normalize('England'), 'ENG'],
  [normalize('Scotland'), 'SCO'],
  [normalize('Wales'), 'WAL'],
  [normalize('Northern Ireland'), 'NIR'],
  [normalize('Spain'), 'ESP'],
  [normalize('France'), 'FRA'],
  [normalize('Italy'), 'ITA'],
  [normalize('Switzerland'), 'SUI'],
  [normalize('United States'), 'USA'],
  [normalize('USA'), 'USA'],
  [normalize('EUA'), 'USA'],
  [normalize('Japan'), 'JPN'],
  [normalize('South Korea'), 'KOR'],
  [normalize('North Korea'), 'PRK'],
  [normalize('Saudi Arabia'), 'KSA'],
  [normalize('Ivory Coast'), 'CIV'],
  [normalize('Czech Republic'), 'CZE'],
  [normalize('República Tcheca'), 'CZE'],
  [normalize('Cape Verde'), 'CPV'],
  [normalize('Hong Kong'), 'HKG'],
  [normalize('Macau'), 'MAC'],
  [normalize('Macao'), 'MAC'],
  [normalize('Palestina'), 'PLE'],
  [normalize('Palestine'), 'PLE'],
  [normalize('Myanmar'), 'MYA'],
  [normalize('Birmânia'), 'MYA'],
  [normalize('RD Congo'), 'COD'],
  [normalize('República Democrática do Congo'), 'COD'],
  [normalize('Vaticano'), 'VAT'],
  [normalize('Burkina Faso'), 'BFA'],
  [normalize('Suazilândia'), 'SWZ'],
  [normalize('Antártida'), 'ATA'],
  [normalize('Antarctica'), 'ATA'],
])

const nameToIso = new Map<string, string>([
  ...codes.map((iso) => [normalize(names.of(iso) || iso), iso] as const),
  ...'AQ PS FM MH NR PW TV FK GG JE IM NF MP VI VG CK NU'.split(' ').map((iso) => [
    normalize(names.of(iso) || iso),
    iso,
  ] as const),
  [normalize('Antártida'), 'AQ'],
  [normalize('Antarctica'), 'AQ'],
  [normalize('Kosovo'), 'XK'],
  [normalize('Holanda'), 'NL'],
  [normalize('Países Baixos'), 'NL'],
])

const ukSubdivisionFlagCodes: Record<string, string> = {
  [normalize('Inglaterra')]: 'gb-eng',
  [normalize('England')]: 'gb-eng',
  [normalize('Escócia')]: 'gb-sct',
  [normalize('Scotland')]: 'gb-sct',
  [normalize('País de Gales')]: 'gb-wls',
  [normalize('Wales')]: 'gb-wls',
  [normalize('Irlanda do Norte')]: 'gb-nir',
  [normalize('Northern Ireland')]: 'gb-nir',
}

export function countryFlagCode(country: string) {
  const key = normalize(country.trim())
  if (!key) return ''
  const subdivision = ukSubdivisionFlagCodes[key]
  if (subdivision) return subdivision
  const iso = nameToIso.get(key)
  return iso ? iso.toLowerCase() : ''
}

/** URL da bandeira (flagcdn) — funciona no Windows, onde emoji de país costuma falhar. */
export function countryFlagUrl(country: string, width = 24) {
  const code = countryFlagCode(country)
  if (!code) return null
  return `https://flagcdn.com/w${width}/${code}.png`
}

export function nationalCountryKey(country: string) {
  const key = normalize((country || 'Brasil').trim())
  return countryCodes.get(key) || key
}

export function isListedCountry(value: string) {
  const key = normalize(value.trim())
  return key.length >= 2 && countries.some((country) => normalize(country) === key)
}

export function countryCode(country: string) {
  const known = countryCodes.get(normalize(country.trim()))
  if (known) return known
  const letters = normalize(country)
    .replace(/[^a-z]/g, '')
    .slice(0, 3)
    .toUpperCase()
  return letters.length >= 2 ? letters : 'SEL'
}

type Box = { top: number; left: number; width: number; maxHeight: number }

export default function CountrySelect({
  value,
  onChange,
  disabled,
  label,
  placeholder = 'Pesquisar ou inventar um país...',
  allowCustom = true,
  required = true,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  label: string
  placeholder?: string
  allowCustom?: boolean
  required?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const baseOptions = useMemo(
    () => (value && !countries.includes(value) ? [value, ...countries] : countries),
    [value],
  )

  const trimmedQuery = showAll ? '' : value.trim()
  const normQuery = normalize(trimmedQuery)

  const filtered = useMemo(() => {
    if (!normQuery) return baseOptions
    return baseOptions.filter((c) => normalize(c).includes(normQuery))
  }, [baseOptions, normQuery])

  const exactMatch = useMemo(
    () => !!normQuery && countries.some((c) => normalize(c) === normQuery),
    [normQuery],
  )

  const canCreate = allowCustom && trimmedQuery.length >= 2 && !exactMatch
  const items = useMemo(
    () =>
      canCreate
        ? [
            { value: trimmedQuery, custom: true },
            ...filtered
              .filter((c) => normalize(c) !== normQuery)
              .map((c) => ({ value: c, custom: false })),
          ]
        : filtered.map((c) => ({ value: c, custom: false })),
    [canCreate, trimmedQuery, filtered, normQuery],
  )

  // Posiciona o menu em fixed, colado no campo. Fica dentro do <dialog> quando o campo está num modal,
  // porque o conteúdo de um dialog aberto fica acima do resto da página (top layer).
  useLayoutEffect(() => {
    if (!open) return
    const input = inputRef.current
    if (!input) return
    setHost(input.closest('dialog') ?? document.body)
    const place = () => {
      const r = input.getBoundingClientRect()
      const viewport = window.visualViewport
      const bottom = (viewport?.height ?? window.innerHeight) + (viewport?.offsetTop ?? 0)
      const below = bottom - r.bottom - 12
      const above = r.top - (viewport?.offsetTop ?? 0) - 12
      const upwards = below < 160 && above > below
      const maxHeight = Math.min(230, Math.max(44, upwards ? above : below))
      const menuHeight = Math.min(maxHeight, Math.max(44, items.length * 38 + 12))
      setBox({
        top: upwards ? r.top - menuHeight - 5 : r.bottom + 5,
        left: r.left,
        width: r.width,
        maxHeight: menuHeight,
      })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    window.visualViewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      window.visualViewport?.removeEventListener('resize', place)
    }
  }, [open, items.length])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
      setShowAll(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const selectCountry = (country: string) => {
    onChange(country)
    setShowAll(false)
    setOpen(false)
  }

  const menu =
    open && !disabled && box && host
      ? createPortal(
          <div
            ref={menuRef}
            className="country-select-menu"
            id={listId}
            role="listbox"
            aria-label={label}
            style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
          >
            {items.length ? (
              items.map((item, idx) => {
                const selected = normalize(item.value) === normalize(value)
                return (
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    key={`${item.custom ? 'custom:' : ''}${item.value}`}
                    className={`country-select-option${idx === activeIndex ? ' active' : ''}${selected ? ' selected' : ''}${item.custom ? ' custom' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectCountry(item.value)}
                  >
                    <span>
                      {item.custom ? (
                        <>
                          <Plus size={13} /> Usar “{item.value}”
                        </>
                      ) : (
                        item.value
                      )}
                    </span>
                    {item.custom ? <small>Personalizado</small> : selected && <Check size={14} />}
                  </button>
                )
              })
            ) : (
              <div className="country-select-empty">
                Digite pelo menos 2 caracteres para criar um país.
              </div>
            )}
          </div>,
          host,
        )
      : null

  return (
    <div className="country-select" ref={rootRef}>
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        required={required}
        minLength={required ? 2 : undefined}
        maxLength={60}
        disabled={disabled}
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          if (disabled) return
          setOpen(true)
          setShowAll(false)
          setActiveIndex(0)
        }}
        onBlur={(event) => {
          if (
            !rootRef.current?.contains(event.relatedTarget as Node | null) &&
            !menuRef.current?.contains(event.relatedTarget as Node | null)
          ) {
            setOpen(false)
            setShowAll(false)
          }
        }}
        onChange={(e) => {
          onChange(e.target.value)
          setShowAll(false)
          setOpen(true)
          setActiveIndex(0)
        }}
        onKeyDown={(e) => {
          if (disabled) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActiveIndex((i) => Math.min(i + 1, Math.max(0, items.length - 1)))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActiveIndex((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter' && open) {
            if (items[activeIndex]) {
              e.preventDefault()
              selectCountry(items[activeIndex].value)
            } else {
              setOpen(false)
            }
          } else if (e.key === 'Escape') {
            if (open) {
              e.preventDefault()
              e.stopPropagation()
            }
            setOpen(false)
            setShowAll(false)
          }
        }}
      />
      <button
        type="button"
        className="country-select-toggle"
        tabIndex={-1}
        aria-label="Abrir lista de países"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (disabled) return
          setOpen((o) => {
            const next = !o
            setShowAll(next)
            return next
          })
          setActiveIndex(0)
        }}
      >
        <ChevronDown size={15} />
      </button>
      {menu}
    </div>
  )
}
