/** Domains and starting courses from the Project Overview. Order matches the app's sign-up lists. */
export const DOMAINS = [
  ['ARTS', 'Arts', 'Arts'],
  ['FIN', 'Finance/Economics', 'Finance/Économie'],
  ['PSCI', 'Pure Science', 'Sciences pures'],
  ['MATH', 'Mathematics', 'Mathématiques'],
  ['SOC', 'Social Science', 'Sciences sociales'],
  ['HENV', 'Human/Environmental Science', 'Sciences humaines et environnementales'],
  ['CS', 'Computer Science', 'Informatique'],
  ['LING', 'Linguistics', 'Linguistique'],
] as const;

type DomainCode = (typeof DOMAINS)[number][0] | null;

/** code, domain, English, French, topics (separated by semicolons) used to build every band's blueprint. */
type Course = readonly [string, DomainCode, string, string, string];

export const COURSES: readonly Course[] = [
  ['CLASSICAL_LITERATURE', 'ARTS', 'Classical Literature', 'Littérature classique', 'Greek epics and tragedy; Latin poetry; medieval literature; classical theatre; authors and movements'],
  ['WORLD_HISTORY', 'ARTS', 'World History', 'Histoire du monde', 'ancient civilisations; empires and trade; revolutions; the world wars; decolonisation'],
  ['AFRICAN_HISTORY', 'ARTS', 'African History', 'Histoire de l’Afrique', 'ancient kingdoms; trans-Saharan trade; the slave trades; colonisation and resistance; independence movements'],
  ['MUSIC_THEORY', 'ARTS', 'Music Theory', 'Théorie musicale', 'notation; rhythm and metre; scales and keys; intervals and chords; musical form'],
  ['CONTEMPORARY_LITERATURE', 'ARTS', 'Contemporary Literature', 'Littérature contemporaine', 'the modern novel; African literature; francophone writing; literary prizes; narrative techniques'],
  ['INTRO_FINANCE', 'FIN', 'Introduction to Finance', 'Introduction à la finance', 'time value of money; risk and return; financial institutions; money markets; financial statements'],
  ['FINANCIAL_MARKETS', 'FIN', 'Financial Markets', 'Marchés financiers', 'primary and secondary markets; equities; bonds; derivatives; market regulation'],
  ['CORPORATE_FINANCE', 'FIN', 'Corporate Finance', 'Finance d’entreprise', 'capital budgeting; cost of capital; capital structure; dividends; working capital'],
  ['GENERAL_ECONOMICS', 'FIN', 'General Economics', 'Économie générale', 'supply and demand; market structures; national income; inflation and unemployment; international trade'],
  ['FINANCIAL_HISTORY', 'FIN', 'Financial History', 'Histoire financière', 'the origins of money; early banking; bubbles and crashes; the gold standard; financial crises'],
  ['PUBLIC_POLICY', 'FIN', 'Public Policy', 'Politiques publiques', 'fiscal policy; monetary policy; taxation; public goods; policy evaluation'],
  ['FINANCIAL_MATHEMATICS', 'FIN', 'Financial Mathematics', 'Mathématiques financières', 'simple and compound interest; annuities; loan amortisation; discounting; bond pricing'],
  ['GAME_THEORY', 'FIN', 'Game Theory', 'Théorie des jeux', 'dominant strategies; Nash equilibrium; sequential games; repeated games; auctions'],
  ['ECONOMETRICS', 'FIN', 'Econometrics', 'Économétrie', 'linear regression; hypothesis testing; time series; endogeneity; model diagnostics'],
  ['GENERAL_PHYSICS', 'PSCI', 'General Physics', 'Physique générale', 'units and measurement; motion and forces; energy; electricity and magnetism; waves and optics'],
  ['CHEMISTRY', 'PSCI', 'Organic and Inorganic Chemistry', 'Chimie organique et inorganique', 'the periodic table; chemical bonding; acids and bases; functional groups; reaction mechanisms'],
  ['GENERAL_MATHEMATICS', 'PSCI', 'General Mathematics', 'Mathématiques générales', 'arithmetic; algebra; functions; geometry; basic probability'],
  ['MECHANICS', 'PSCI', 'Mechanics', 'Mécanique', 'kinematics; Newton’s laws; work and energy; momentum; rotation and equilibrium'],
  ['FUNDAMENTAL_MATHS', 'MATH', 'Fundamental Maths', 'Mathématiques fondamentales', 'numbers and operations; fractions and percentages; powers and roots; equations; sets and logic'],
  ['LINEAR_ALGEBRA', 'MATH', 'Linear Algebra', 'Algèbre linéaire', 'vectors; matrices; determinants; linear maps; eigenvalues'],
  ['CALCULUS', 'MATH', 'Calculus', 'Analyse', 'limits; derivatives; integrals; series; differential equations'],
  ['DISCRETE_MATHEMATICS', 'MATH', 'Discrete Mathematics', 'Mathématiques discrètes', 'logic and proof; combinatorics; graph theory; recurrences; modular arithmetic'],
  ['TRIGONOMETRY', 'MATH', 'Trigonometry', 'Trigonométrie', 'angles and radians; trigonometric ratios; identities; triangle laws; periodic functions'],
  ['GEOMETRY', 'MATH', 'Geometry', 'Géométrie', 'angles and polygons; circles; areas and volumes; coordinate geometry; transformations'],
  ['STATISTICS', 'MATH', 'Statistics', 'Statistiques', 'averages and spread; distributions; sampling; confidence intervals; hypothesis tests'],
  ['PROBABILITY', 'MATH', 'Probability', 'Probabilités', 'events and counting; conditional probability; random variables; common distributions; limit theorems'],
  ['SOCIOLOGY', 'SOC', 'Sociology', 'Sociologie', 'founding thinkers; socialisation; social structure; institutions; research methods'],
  ['ANTHROPOLOGY', 'SOC', 'Anthropology', 'Anthropologie', 'culture; kinship; ritual and religion; fieldwork; human evolution'],
  ['PSYCHOLOGY', 'SOC', 'Psychology', 'Psychologie', 'learning; memory; development; personality; research methods'],
  ['BEHAVIOURAL_ECONOMICS', 'SOC', 'Behavioural Economics', 'Économie comportementale', 'heuristics and biases; prospect theory; framing; nudges; social preferences'],
  ['POLITICS', 'SOC', 'Politics', 'Science politique', 'political systems; ideologies; elections; international organisations; political thinkers'],
  ['HUMAN_BIOLOGY', 'HENV', 'Human Biology', 'Biologie humaine', 'cells and tissues; organ systems; nutrition; genetics; immunity'],
  ['NATURAL_SCIENCE', 'HENV', 'Natural Science', 'Sciences naturelles', 'living things; ecosystems; rocks and soils; weather; the solar system'],
  ['GENERAL_GEOGRAPHY', 'HENV', 'General Geography', 'Géographie générale', 'continents and oceans; relief and rivers; climate; population; countries and capitals'],
  ['BIOGEOGRAPHY', 'HENV', 'Biogeography', 'Biogéographie', 'biomes; species distribution; island biogeography; continental drift; conservation'],
  ['MARINE_BIOLOGY', 'HENV', 'Marine Biology', 'Biologie marine', 'marine zones; plankton; fish and marine mammals; coral reefs; ocean ecology'],
  ['INTRO_CS', 'CS', 'Intro to Computer Science', 'Introduction à l’informatique', 'hardware and software; binary and data; programming basics; networks; computing history'],
  ['ALGORITHMS', 'CS', 'Algorithms', 'Algorithmique', 'searching; sorting; complexity; recursion and dynamic programming; graph algorithms'],
  ['DATA_STRUCTURES', 'CS', 'Data Structures', 'Structures de données', 'arrays and lists; stacks and queues; hash tables; trees; graphs'],
  ['COMPUTATIONAL_THINKING', 'CS', 'Computational Thinking', 'Pensée computationnelle', 'decomposition; pattern recognition; abstraction; algorithm design; logic puzzles'],
  ['SYSTEM_DESIGN', 'CS', 'System Design', 'Conception de systèmes', 'scalability; caching; load balancing; databases; reliability'],
  ['MACHINE_LEARNING', 'CS', 'Machine Learning', 'Apprentissage automatique', 'supervised and unsupervised learning; model evaluation; overfitting; neural networks; features'],
  ['OPERATING_SYSTEMS', 'CS', 'Operating Systems', 'Systèmes d’exploitation', 'processes and threads; scheduling; memory management; file systems; concurrency'],
  ['TROUBLESHOOTING', 'CS', 'Troubleshooting', 'Dépannage informatique', 'hardware faults; network problems; reading error messages; logs; systematic diagnosis'],
  ['WEB_DEVELOPMENT', 'CS', 'Web Development', 'Développement web', 'HTML; CSS; JavaScript; HTTP; web security'],
  ['DATA_MODELLING', 'CS', 'Data Modelling', 'Modélisation des données', 'entities and relationships; keys; normalisation; SQL; indexes'],
  ['LINUX', 'CS', 'Linux', 'Linux', 'shell commands; permissions; processes; file system layout; package management'],
  ['DEVOPS', 'CS', 'DevOps', 'DevOps', 'version control; continuous integration; containers; monitoring; infrastructure as code'],
  ['BASIC_ENGLISH', 'LING', 'Basic English', 'Anglais de base', 'vocabulary; verb tenses; sentence structure; prepositions; everyday expressions'],
  ['FRENCH', 'LING', 'French', 'Français', 'grammar; conjugation; agreement; vocabulary; spelling'],
  ['CHINESE', 'LING', 'Chinese', 'Chinois', 'pinyin and tones; common characters; greetings; numbers and time; basic grammar'],
  ['GERMAN', 'LING', 'German', 'Allemand', 'articles and gender; cases; verb conjugation; word order; everyday vocabulary'],
  ['RUSSIAN', 'LING', 'Russian', 'Russe', 'the Cyrillic alphabet; greetings; noun cases; verb aspect; everyday vocabulary'],
  ['GENERAL_KNOWLEDGE', null, 'General Knowledge', 'Culture générale', 'geography; history; science; arts and culture; inventions'],
  ['GENERAL_HISTORY', null, 'General History', 'Histoire générale', 'antiquity; the middle ages; the modern era; the twentieth century; historic figures'],
  ['ECONOMICS', null, 'Economics', 'Économie', 'scarcity and choice; markets; money and banking; growth; trade'],
  ['BIOLOGY', null, 'Biology', 'Biologie', 'cells; genetics; evolution; plants and animals; ecology'],
];

/** The additional courses a player may pick, in the order the app lists them. */
export const ADDITIONAL_COURSES = [
  'GENERAL_KNOWLEDGE', 'GENERAL_MATHEMATICS', 'GENERAL_HISTORY', 'NATURAL_SCIENCE', 'ECONOMICS', 'INTRO_FINANCE',
  'BIOLOGY', 'INTRO_CS',
];

export const FACTS: readonly (readonly [string, string])[] = [
  ['Light from the Sun takes a little over eight minutes to reach the Earth.', 'La lumière du Soleil met un peu plus de huit minutes pour atteindre la Terre.'],
  ['Mount Cameroon is an active volcano and the highest peak in Central Africa.', 'Le mont Cameroun est un volcan actif et le plus haut sommet d’Afrique centrale.'],
  ['An octopus has three hearts.', 'Une pieuvre possède trois cœurs.'],
  ['The Nile flows from south to north.', 'Le Nil coule du sud vers le nord.'],
  ['Pure water boils at a lower temperature at high altitude.', 'L’eau pure bout à une température plus basse en haute altitude.'],
  ['Zero is an even number.', 'Zéro est un nombre pair.'],
  ['Sharks existed before the first trees.', 'Les requins existaient avant les premiers arbres.'],
  ['The French and English languages are both official in Cameroon.', 'Le français et l’anglais sont tous deux des langues officielles au Cameroun.'],
  ['A day on Venus is longer than its year.', 'Un jour sur Vénus dure plus longtemps que son année.'],
  ['The number one is not a prime number.', 'Le nombre un n’est pas un nombre premier.'],
];

/** Plausible first names from both language regions, for computer opponents. */
export const BOT_NAMES = [
  'Nadege', 'Brice', 'Yannick', 'Fadimatou', 'Cedric', 'Manka', 'Tabe', 'Solange', 'Aissatou', 'Boris', 'Ngwa', 'Carine',
  'Delphine', 'Ebai', 'Franck', 'Gaelle', 'Hamidou', 'Ines', 'Joel', 'Kelly', 'Lionel', 'Mireille', 'Nfor', 'Ornella',
  'Patrick', 'Rosine', 'Samira', 'Terence', 'Ulrich', 'Vanessa', 'Wilfried', 'Yvette',
];
