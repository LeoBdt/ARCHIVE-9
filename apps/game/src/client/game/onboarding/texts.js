/* ---------- every word of the first minutes, in one place ---------- */
// what a channel is called when it is spoken of: its emoji and its bar go, the sentence keeps its name
const said = (channel) => channel.replace(/^[^\p{L}\p{N}]+/u, "").trim() || channel;
const of = (name) => (/^[aeiouyàâäéèêëîïôöùûüœæ]/i.test(name) ? `d'${name}` : `de ${name}`);
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} et ${names.at(-1)}`);

export const TXT = {
  // the pass
  pass: "Laissez-passer",
  made: "Voici ton personnage",
  from: "Je l'ai fabriqué à partir de ta photo de profil.",
  fromNone: "Tu n'as pas de photo de profil sur Discord. Je t'ai habillé à la couleur de ton avatar par défaut.",
  since: "Membre du serveur depuis le\u00a012\u00a0mars\u00a02024", // prod: the day they joined
  you: "Toi",
  outfit: "Ta tenue",
  outfits: ["Comme sur ta photo", "Idée 1", "Idée 2", "Idée 3"], outfitNone: "À tes couleurs", outfitMine: "La tienne",
  prev: "Tenue précédente", next: "Tenue suivante",
  mine: "C'est moi", wardrobe: "Ouvrir la garde-robe", skip: "Passer l'accueil",
  visa: "Visa", stamp: "Admis",
  // the first letter
  word: "Ton premier message",
  wordLead: "Ici, un message devient une lettre. Écris-moi la tienne\u00a0: tu me l'apporteras au château.",
  wordNote: "Elle reste entre nous. Rien ne part sur Discord.",
  words: { hello: "Salut\u00a0!", what: "C'est quoi, ici\u00a0?", passing: "Je ne fais que passer." },
  noWord: "Entrer sans lettre", back: "Retour",
  to: "Pour ARCHIVE-9",
  // the way in
  gate: "Laissez-passer en règle. J'ouvre.",
  town: "Voilà votre serveur. Une maison par salon.",
  letters: "Chaque message y devient une lettre.",
  eye: "Et elles finissent toutes ici, chez moi.",
  // the road
  go: "À toi. Suis le fil rouge, il mène chez moi.",
  idle: (keys) => `Pour avancer, garde la touche ${keys[0]} enfoncée.`,
  house: (channel, who) => `Ici, c'est ${said(channel)}. ${list(who)} ${who.length > 1 ? "y sont" : "y est"} en ce moment.`,
  passingBy: (who, channel) => (who ? `Une lettre ${of(who)}, partie du salon ${said(channel)}. Regarde où elle va.` : "Une lettre vient de partir. Regarde où elle va."),
  following: "Elle va au Tri. C'est là que je décide si je réponds.",
  bridge: "Le pont-levis. Derrière, tu es dans ma tête.",
  here: "C'est moi, là-haut. Donne-moi ta lettre.",
  resume: "Tu as encore ta lettre. Le fil rouge mène chez moi.",
  leave: "Passer",
  left: "Garde ta lettre pour une autre fois. Le Royaume est à toi.",
  // the keys
  k: { walk: "marcher", turn: "regarder autour", run: "courir", follow: "la suivre", back: "revenir à toi", give: "donner ta lettre", map: "la carte", alt: "voir ce qui se clique", wave: (who) => `faire un geste à ${who}` },
  drag: "Glisser", click: "Clic", shift: "Maj", esc: "Échap", hold: "Maintenir",
  // the answer
  answer: {
    hello: (who) => `Salut${who ? ` ${who}` : ""}. Content de te voir en vrai. Enfin, en cubes.`,
    what: () => "C'est votre serveur, avec des murs. Vos salons, vos messages, et moi au milieu.",
    passing: () => "Passe quand tu veux, la porte reste ouverte.",
  },
  answerMore: "Tu viens de faire la route de tous vos messages. C'est comme ça qu'ils arrivent jusqu'à moi.",
  pay: (n) => `Pour la course, ${n}\u00a0ROY.`,
  take: (n) => `Prendre les ${n}\u00a0ROY`, close: "Ranger la lettre",
  sign: "ARCHIVE-9",
  reason: "Première lettre",
  // and then
  free: "Tu es chez toi. Par où tu commences\u00a0?",
  boards: { salon: (who) => `${list(who)} ${who.length > 1 ? "y sont" : "y est"}`, shop: "La boutique", shopWhy: "Pour dépenser tes ROY", secret: "Un secret" },
  alone: "Me débrouiller seul",
  off: "Le fil rouge t'y emmène.",
  mapSay: "Perdu\u00a0? La carte sait toujours où tu es.",
  // the three other ways in (variants.js)
  b: { here: "Te voilà chez moi. Je suis ARCHIVE-9." },
  c: {
    name: "ARCHIVE-1",
    hello: "Te voilà. Je garde la porte. Viens, je te fais visiter.",
    follow: "Je marche devant. Si tu t'arrêtes, je t'attends.",
    town: "Une maison par salon. Ceux que tu croises sont vos membres.",
    letters: "Les lettres qui te doublent sont vos messages. Elles vont au château, comme nous.",
    bridge: "Après le pont, c'est chez ARCHIVE-9.",
    there: "C'est lui, là-haut. Moi, je retourne à ma porte.",
    free: "Vas-y, visite. Je retourne à ma porte.",
    bye: "Bonne visite. Je suis à la porte si tu me cherches.",
    alone: "Continuer seul",
  },
  d: { one: "Ici, chaque message voyage en lettre.", two: "Toi aussi, tu viens d'arriver." },
  // coming back
  again: (who, left) => `Te revoilà${who ? `, ${who}` : ""}.${left > 1 ? ` Il te reste ${left} secrets à trouver.` : left ? " Il te reste un secret à trouver." : ""}`,
  replay: "Rejouer l'accueil",
};
