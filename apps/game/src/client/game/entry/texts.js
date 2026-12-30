/* ---------- the words this version adds to the entry. Everything else it says comes from ui/wardrobe-screens.js, unchanged ---------- */
export const TXT = {
  // before the booklet: ARCHIVE-9 at the gate
  hello: {
    title: (who) => (who ? `Bonjour ${who}\u00a0!` : "Bonjour\u00a0!"),
    lines: [
      "Moi, c'est ARCHIVE-9. Je suis content que tu sois là.",
      "Derrière cette porte, c'est votre serveur\u00a0: chaque salon a sa maison, et chaque message y voyage en lettre.",
      "Je te prépare un laissez-passer, je t'ouvre, et on se retrouve au château.",
    ],
    reply: "Dire bonjour",
  },
  admitted: "Admis",
  visa: "Visa",
  since: "Membre du serveur depuis le\u00a012\u00a0mars\u00a02024", // the same line, its date in one piece. Prod: the day they joined
  turnLeft: "Tourner à gauche",
  turnRight: "Tourner à droite",
  market: (paid) => `Au marché, ${paid} pièces`, // read aloud only
};
