// src/config/equipmentReference.ts
// =====================================================================
// Référentiel des équipements, utilisé par le triage des tickets.
//
// Pour chaque type d'équipement : comment le reconnaître, de quel corps de
// métier il relève, quelle priorité par défaut, et quels mots dans la
// description doivent faire monter la priorité.
//
// L'IA reçoit ce référentiel comme base de connaissance ; si l'IA est
// indisponible, ces mêmes règles décident seules.
//
// Pour ajouter un équipement : copier un bloc et adapter. Les « categoryHints »
// sont comparés (sans accents, en minuscules) aux noms des catégories de
// maintenance enregistrées dans la base.
// =====================================================================

export type PriorityCode = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface EquipmentReference {
  type: string;
  label: string;
  /** Icônes du dashboard (champ MaintenanceAsset.icon) correspondant à ce type. */
  icons: string[];
  /** Mots reconnus dans le nom, le code ou la catégorie de l'équipement. */
  keywords: string[];
  /** Noms possibles de la catégorie de maintenance (Plomberie, Électricité…). */
  categoryHints: string[];
  basePriority: PriorityCode;
  /** Mots qui rendent le ticket CRITIQUE (danger, inondation, personne bloquée…). */
  criticalKeywords: string[];
  /** Mots qui rendent le ticket au moins HAUTE priorité. */
  highKeywords: string[];
  /** Pannes typiques : aident l'IA à comprendre la description. */
  typicalIssues: string[];
}

/** Mots qui rendent n'importe quel ticket critique, quel que soit l'équipement. */
export const GLOBAL_CRITICAL_KEYWORDS = [
  'incendie', 'feu', 'fumee', 'flamme', 'brule', 'odeur de gaz', 'fuite de gaz',
  'electrocution', 'etincelle', 'court-circuit', 'inondation', 'inonde',
  'bloque dans', 'coince dans', 'personne bloquee', 'blesse', 'blessure', 'danger',
];

export const GLOBAL_HIGH_KEYWORDS = [
  'urgent', 'ne fonctionne plus du tout', 'hors service', 'en panne totale',
  'client se plaint', 'impossible de dormir', 'pas d\'eau chaude', 'coupure',
];

export const EQUIPMENT_REFERENCE: EquipmentReference[] = [
  {
    type: 'ELECTRICAL_OUTLET',
    label: 'Prise / installation électrique',
    icons: ['PlugZap'],
    keywords: ['prise', 'electri', 'interrupteur', 'disjoncteur', 'cable'],
    categoryHints: ['electricite', 'electrique', 'electrical'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['etincelle', 'fumee', 'brule', 'chaud au toucher', 'decharge', 'grille'],
    highKeywords: ['plus de courant', 'disjoncte', 'coupure'],
    typicalIssues: ['prise qui ne fonctionne pas', 'prise arrachée', 'disjoncteur qui saute'],
  },
  {
    type: 'ELECTRICAL_PANEL',
    label: 'Tableau électrique',
    icons: ['PanelTop'],
    keywords: ['tableau electrique', 'armoire electrique', 'compteur'],
    categoryHints: ['electricite', 'electrique'],
    basePriority: 'HIGH',
    criticalKeywords: ['etincelle', 'fumee', 'odeur de brule', 'bruit electrique', 'grésillement'],
    highKeywords: ['coupure', 'disjoncte'],
    typicalIssues: ['coupure générale', 'disjoncteur général qui saute'],
  },
  {
    type: 'LIGHTING',
    label: 'Éclairage / lampe',
    icons: ['LampDesk'],
    keywords: ['lampe', 'ampoule', 'eclairage', 'luminaire', 'spot', 'neon'],
    categoryHints: ['electricite', 'electrique', 'eclairage'],
    basePriority: 'LOW',
    criticalKeywords: ['etincelle', 'fumee', 'brule'],
    highKeywords: ['plus aucune lumiere', 'chambre dans le noir', 'escalier dans le noir'],
    typicalIssues: ['ampoule grillée', 'lampe qui clignote'],
  },
  {
    type: 'AIR_CONDITIONING',
    label: 'Climatisation',
    icons: ['AirVent'],
    keywords: ['clim', 'climatisation', 'climatiseur', 'split', 'ventilation', 'cvc'],
    categoryHints: ['climatisation', 'cvc', 'hvac', 'froid', 'chauffage'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['fumee', 'odeur de brule', 'etincelle'],
    highKeywords: ['fuit', 'eau qui coule', 'ne refroidit plus', 'canicule', 'tres chaud', 'bruit tres fort'],
    typicalIssues: ['ne refroidit pas', 'fuite d’eau du split', 'bruit anormal', 'télécommande'],
  },
  {
    type: 'HEATING',
    label: 'Chauffage / gaz',
    icons: ['Flame'],
    keywords: ['chauffage', 'radiateur', 'chaudiere', 'gaz', 'chauffe-eau', 'ballon'],
    categoryHints: ['chauffage', 'plomberie', 'cvc', 'gaz'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['odeur de gaz', 'fuite de gaz', 'fumee', 'flamme', 'monoxyde'],
    highKeywords: ['pas d\'eau chaude', 'plus de chauffage', 'froid dans la chambre'],
    typicalIssues: ['pas d’eau chaude', 'radiateur froid', 'chaudière en défaut'],
  },
  {
    type: 'SHOWER',
    label: 'Douche / sanitaires',
    icons: ['ShowerHead'],
    keywords: ['douche', 'baignoire', 'wc', 'toilette', 'chasse', 'lavabo', 'sanitaire'],
    categoryHints: ['plomberie', 'sanitaire'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['inondation', 'eau partout', 'deborde', 'plafond qui coule'],
    highKeywords: ['fuite', 'bouche', 'wc bouche', 'pas d\'eau', 'refoule'],
    typicalIssues: ['fuite', 'évacuation bouchée', 'pommeau cassé', 'chasse d’eau'],
  },
  {
    type: 'WATER_TAP',
    label: 'Robinetterie / eau',
    icons: ['Droplets'],
    keywords: ['robinet', 'eau', 'fuite', 'tuyau', 'canalisation', 'evier'],
    categoryHints: ['plomberie'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['inondation', 'eau partout', 'deborde', 'tuyau eclate', 'plafond qui coule'],
    highKeywords: ['fuite', 'goutte', 'pas d\'eau', 'eau marron'],
    typicalIssues: ['robinet qui goutte', 'fuite sous l’évier', 'pression faible'],
  },
  {
    type: 'DOOR_LOCK',
    label: 'Serrure / porte / clé',
    icons: ['KeyRound'],
    keywords: ['serrure', 'porte', 'cle', 'badge', 'poignee', 'fenetre', 'placard', 'menuiserie'],
    categoryHints: ['serrurerie', 'menuiserie', 'porte'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['enferme', 'bloque dans la chambre', 'porte de secours bloquee', 'issue de secours'],
    highKeywords: ['ne ferme plus', 'impossible d\'ouvrir', 'badge ne marche pas', 'chambre ouverte'],
    typicalIssues: ['badge refusé', 'porte qui ne ferme plus', 'poignée cassée'],
  },
  {
    type: 'TV',
    label: 'Télévision',
    icons: ['Tv'],
    keywords: ['tv', 'tele', 'television', 'ecran', 'telecommande'],
    categoryHints: ['electronique', 'audiovisuel', 'informatique', 'electricite'],
    basePriority: 'LOW',
    criticalKeywords: ['fumee', 'etincelle', 'odeur de brule'],
    highKeywords: [],
    typicalIssues: ['pas d’image', 'télécommande', 'chaînes absentes'],
  },
  {
    type: 'PHONE',
    label: 'Téléphone',
    icons: ['Phone'],
    keywords: ['telephone', 'combine'],
    categoryHints: ['telephonie', 'informatique', 'electronique'],
    basePriority: 'LOW',
    criticalKeywords: [],
    highKeywords: ['impossible d\'appeler la reception'],
    typicalIssues: ['pas de tonalité'],
  },
  {
    type: 'NETWORK',
    label: 'Wi-Fi / routeur',
    icons: ['Wifi', 'Router'],
    keywords: ['wifi', 'wi-fi', 'internet', 'routeur', 'reseau', 'connexion'],
    categoryHints: ['informatique', 'reseau', 'it'],
    basePriority: 'LOW',
    criticalKeywords: [],
    highKeywords: ['plus d\'internet dans tout', 'tout l\'etage', 'salle de conference'],
    typicalIssues: ['pas de connexion', 'débit très lent'],
  },
  {
    type: 'FRIDGE',
    label: 'Réfrigérateur / minibar',
    icons: ['Refrigerator'],
    keywords: ['frigo', 'refrigerateur', 'minibar', 'congelateur', 'chambre froide'],
    categoryHints: ['electromenager', 'froid', 'electricite'],
    basePriority: 'LOW',
    criticalKeywords: ['fumee', 'odeur de brule'],
    highKeywords: ['chambre froide', 'cuisine', 'aliments'],
    typicalIssues: ['ne refroidit plus', 'bruit', 'fuite d’eau'],
  },
  {
    type: 'KITCHEN',
    label: 'Équipement de cuisine',
    icons: ['CookingPot'],
    keywords: ['four', 'plaque', 'hotte', 'cuisine', 'friteuse', 'lave-vaisselle'],
    categoryHints: ['cuisine', 'electromenager', 'electricite'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['feu', 'flamme', 'fumee', 'odeur de gaz', 'fuite de gaz'],
    highKeywords: ['service bloque', 'restaurant', 'ne chauffe plus'],
    typicalIssues: ['four qui ne chauffe pas', 'hotte en panne'],
  },
  {
    type: 'WASHING_MACHINE',
    label: 'Machine à laver / blanchisserie',
    icons: ['WashingMachine'],
    keywords: ['machine a laver', 'lave-linge', 'seche-linge', 'blanchisserie', 'buanderie'],
    categoryHints: ['electromenager', 'blanchisserie', 'plomberie'],
    basePriority: 'LOW',
    criticalKeywords: ['fumee', 'inondation', 'odeur de brule'],
    highKeywords: ['fuite', 'blanchisserie arretee'],
    typicalIssues: ['ne démarre pas', 'fuite', 'ne vidange pas'],
  },
  {
    type: 'POOL',
    label: 'Piscine',
    icons: ['Waves'],
    keywords: ['piscine', 'pompe', 'filtration', 'jacuzzi', 'spa'],
    categoryHints: ['piscine', 'plomberie'],
    basePriority: 'MEDIUM',
    criticalKeywords: ['electrocution', 'decharge', 'produit chimique', 'chlore', 'noyade', 'blesse'],
    highKeywords: ['eau trouble', 'eau verte', 'pompe arretee'],
    typicalIssues: ['eau trouble', 'pompe en panne', 'éclairage de bassin'],
  },
  {
    type: 'FIRE_SAFETY',
    label: 'Détecteur incendie / sécurité',
    icons: ['AlarmSmoke'],
    keywords: ['detecteur', 'fumee', 'incendie', 'alarme', 'extincteur', 'sprinkler'],
    categoryHints: ['securite', 'incendie'],
    basePriority: 'HIGH',
    criticalKeywords: ['fumee', 'feu', 'alarme qui sonne', 'extincteur vide', 'detecteur arrache'],
    highKeywords: ['bip', 'clignote', 'pile'],
    typicalIssues: ['détecteur qui bipe', 'alarme déclenchée'],
  },
  {
    type: 'CCTV',
    label: 'Caméra de surveillance',
    icons: ['Cctv'],
    keywords: ['camera', 'video surveillance', 'cctv'],
    categoryHints: ['securite', 'informatique', 'electronique'],
    basePriority: 'MEDIUM',
    criticalKeywords: [],
    highKeywords: ['entree', 'parking', 'caisse'],
    typicalIssues: ['caméra hors ligne', 'image floue'],
  },
  {
    type: 'ELEVATOR',
    label: 'Ascenseur',
    icons: ['ArrowUpDown'],
    keywords: ['ascenseur', 'monte-charge', 'elevator'],
    categoryHints: ['ascenseur', 'electricite', 'mecanique'],
    basePriority: 'HIGH',
    criticalKeywords: ['bloque dans', 'coince', 'personne bloquee', 'porte ouverte entre', 'chute'],
    highKeywords: ['en panne', 'hors service', 'bruit', 'secousse'],
    typicalIssues: ['ascenseur à l’arrêt', 'portes qui se rouvrent', 'secousses'],
  },
];

/** Repli quand aucun équipement n'est reconnu. */
export const DEFAULT_REFERENCE: EquipmentReference = {
  type: 'OTHER',
  label: 'Autre équipement',
  icons: ['PackageSearch'],
  keywords: [],
  categoryHints: ['general', 'divers', 'autre', 'maintenance'],
  basePriority: 'MEDIUM',
  criticalKeywords: [],
  highKeywords: [],
  typicalIssues: [],
};

/** Minuscules, sans accents, espaces normalisés. */
export const normalize = (value?: string | null): string =>
  (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Le mot-clé doit COMMENCER un mot du texte : « eau » trouve « eau » ou « eaux »,
 * mais plus « tableau », « bureau » ou « rideau » (bug corrigé : un tableau
 * décoratif était classé en plomberie). Les préfixes volontaires comme
 * « electri » ou « clim » continuent de fonctionner.
 */
export function matchesKeyword(normalizedText: string, keyword: string): boolean {
  const needle = normalize(keyword);
  if (!needle) return false;
  // Mots très courts (« feu », « eau », « tv », « it ») : mot entier exigé
  // (pluriel s/x toléré), sinon « feu » trouverait « feuille ».
  const end = needle.length <= 3 ? '[sx]?(?![a-z0-9])' : '';
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}${end}`).test(normalizedText);
}

/** Retrouve la fiche de référence d'un équipement (icône d'abord, puis mots-clés). */
export function findReference(asset: {
  name?: string | null;
  code?: string | null;
  category?: string | null;
  icon?: string | null;
}): EquipmentReference {
  if (asset.icon) {
    const byIcon = EQUIPMENT_REFERENCE.find((ref) => ref.icons.includes(asset.icon as string));
    if (byIcon) return byIcon;
  }
  const haystack = normalize(`${asset.name ?? ''} ${asset.code ?? ''} ${asset.category ?? ''}`);
  const byKeyword = EQUIPMENT_REFERENCE.find((ref) =>
    ref.keywords.some((keyword) => matchesKeyword(haystack, keyword)),
  );
  return byKeyword ?? DEFAULT_REFERENCE;
}

export const PRIORITY_RANK: Record<PriorityCode, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};
