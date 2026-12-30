import { sprite } from "./art.js";

/* The icons: 12 × 12 art pixels (24 px on the page), coloured with the letters of INK (art.js). To add one, draw its rows here;
   style-ui2.css then finds it as var(--i-name). */
export const ICONS = {
  map: ["............", "eee......eee", "eCCeeeeeeCCe", "eCCCeCCCeCCe", "eCrCeCCCeCEe", "eCCreCCCeEEe", "eCCCerCCeCCe", "eCCCeCrreCCe", "eEECeCCCerCe", "eEECeCCCeCRe", "eeeeeeeeeeee", ".aaaa..aaaa."],
  book: [".aaaaaaaaaa.", "aBRRRRRRRRda", "aBRRRRRRRRda", "aBRRGGGGRRda", "aBRRGhGgRRda", "aBRRGGggRRda", "aBRRRggRRRda", "aBRRRRRRRRda", "aBddddddddda", "aCCCCCCCCCea", "aaaaaaaaaaaa", "............"],
  sound: ["............", ".....S......", "....SW...G..", "...SWW.G..G.", "sSSSWW..G.G.", "sSSSWW..G.G.", "sSSSWW..G.G.", "sSSSWW..G.G.", "...sSW.G..G.", "....sS...G..", ".....s......", "............"],
  mute: ["............", ".....t......", "....ts......", "...tss......", "ttttss.r..r.", "ttttss.rrrr.", "ttttss..rr..", "ttttss.rrrr.", "...tss.r..r.", "....ts......", ".....t......", "............"],
  noon: [".....GG.....", ".G...GG...G.", "..G......G..", "....GGGG....", "...GhhhhG...", "GG.GhhhhG.GG", "GG.GhhhhG.GG", "...GhhhhG...", "....GGGG....", "..G......G..", ".G...GG...G.", ".....GG....."],
  dawn: ["............", ".....GG.....", ".G...GG...G.", "..G......G..", "....GGGG....", "...GhhhhG...", "...GhhhhG...", "PPPPPPPPPPPP", "............", "..PPPPPPPP..", "............", "....PPPP...."],
  dusk: ["............", "............", ".g...gg...g.", "..g......g..", "....rrrr....", "...rggggr...", "..rggggggr..", "RRRRRRRRRRRR", "............", "..RRRRRRRR..", "............", "....RRRR...."],
  night: ["............", "....hhG..w..", "...hhG......", "..hhG.....w.", "..hhG.......", "..hhG.......", "..hhhG....G.", "..hhhhGGGGG.", "...hhhhhhG..", "....hhhhG...", "............", "............"],
  hour: ["....SSSS....", "..SSCCCCSS..", ".SCCCrCCCCS.", ".SCCCrCCCCS.", "SCCCCrCCCCCS", "SCCCCrCCCCCS", "SCCCCrrrrCCS", "SCCCCCCCCCCS", ".SCCCCCCCCS.", ".SCCCCCCCCS.", "..SSCCCCSS..", "....SSSS...."],
  veil: ["............", "......GGG...", ".....GhhhG..", "...WWWhhhG..", "..WwwwWhGW..", ".WwwwwwWwwW.", ".WwwwwwwwwwW", "WwwwwwwwwwwW", "WSSSSSSSSSSW", ".uuuuuuuuuu.", "............", "............"],
  cloud: ["............", "............", "....WWW.....", "...WwwwWWW..", "..WwwwwwwwW.", ".WwwwwwwwwwW", "WwwwwwwwwwwW", "WwwwwwwwwwwW", "WSSSSSSSSSSW", ".uuuuuuuuuu.", "............", "............"],
  rain: ["............", "....WWW.....", "...WwwwWWW..", "..WwwwwwwwW.", ".WSSSSSSSSSW", ".uuuuuuuuuu.", "............", "..m..m..m...", ".m..m..m....", "............", "...m..m..m..", "..m..m..m..."],
  storm: ["............", "....uuu.....", "...usssuuu..", "..usssssssu.", ".utttttttttu", ".tttttGGttt.", ".....GG.....", "....GGG.....", "...GGGGG....", ".....GG.....", "....GG......", "....G......."],
  snow: [".....W......", "..W..W..W...", "...W.W.W....", "....WWW.....", "WWWWWwWWWWW.", "....WWW.....", "...W.W.W....", "..W..W..W...", ".....W......", "............", "............", "............"],
  pixels: ["............", ".PPPPP.GGGG.", ".PrrrR.Gggo.", ".PrrrR.Gggo.", ".PrrrR.Gggo.", ".RRRRR.oooo.", "............", ".mmmmM.EEEE.", ".mmmmM.EEEF.", ".mmmmM.EEEF.", ".MMMMM.FFFF.", "............"],
  options: ["............", "..ww........", "ssWSssssssss", "tkWStttttttt", "..SS........", ".......ww...", "sssssssPrsss", "tttttttPrttt", ".......RR...", "............", "............", "............"],
  crown: ["............", ".....GG.....", "G....GG....G", "Gh..GhGG..hG", "GGh.GhGG.hGG", "GGGGGGGGGGGG", "GGGGGGGGGGGG", "gGRGGPrGGRGg", "gggggggggggg", "oooooooooooo", "............", "............"],
  people: ["............", "...SSS......", "...SWS..tst.", "...SSS..tst.", "....S...ttt.", "..PrrrR.MmM.", ".PrrrrrRMmmM", ".rrrrrrRMmmM", ".rrrrrrRMmmM", ".RRRRRRRMMMM", "............", "............"],
  plug: ["............", "........S.S.", "........S.S.", "......kWWWWW", "......kWSSSs", "......kSSSSs", ".......kSSs.", "........rr..", ".......rr...", "..rrrrrr....", ".rr.........", "rr.........."],
  windows: ["SSSSSSSS....", "SrrrrrrS....", "SSSSSSSS....", "SppppppS....", "SpppWWWWWWWW", "SpppWrrrrrrW", "SpppWWWWWWWW", "SSSSWppppppW", "....WppppppW", "....WppppppW", "....WppppppW", "....WWWWWWWW"],
  update: ["............", "...EEEEE....", "..EFFFFFE.E.", ".EF.....FEE.", ".E......EEE.", "............", ".EEE......E.", ".EEF.....FE.", ".E.EFFFFFE..", "....EEEEE...", "............", "............"],
  lock: ["............", "....SSSS....", "...Ss..sS...", "...Ss..sS...", "...Ss..sS...", "..hGGGGGGg..", "..GGGkkGGg..", "..GGGkkGGg..", "..GGGGkGGg..", "..ggggggoo..", "............", "............"],
  full: ["............", "..S...S...S.", ".SWS.SWS.SWS", "..S...S...S.", ".rrr.rrr.rrr", ".rRR.rRR.rRR", ".rRR.rRR.rRR", "............", "bbbbbbbbbbbb", "BaBaBaBaBaBa", "............", "............"],
};
// the mouse, 9 × 11: l the left button, w the wheel; `side`: an arrow each way, the hand drags
const mouse = (l, w) => ["..kkkkk..", `.k${l}${l}k${l === "r" ? "WW" : "WW"}k.`, `k${l}${l}${l}kWWWk`, `k${l}${l}${l}${w}WWWk`, `k${l}${l}${l}${w}WWWk`, "kkkkkkkkk", "kWWWWWWSk", "kWWWWWWSk", "kWWWWWSSk", ".kWWWSSk.", "..kkkkk.."];
const drag = (rows) => rows.map((r, y) => ({ 4: ".r", 5: "rr", 6: ".r" }[y] ?? "..") + "." + r + "." + ({ 4: "r.", 5: "rr", 6: "r." }[y] ?? ".."));
export const MICE = { clic: mouse("r", "k"), molette: mouse("W", "r"), souris: mouse("W", "k"), glisser: drag(mouse("r", "k")) };
export const iconRules = () => [...Object.entries(ICONS).map(([k, rows]) => `--i-${k}:url(${sprite(rows)})`), ...Object.entries(MICE).map(([k, rows]) => `--i-m-${k}:url(${sprite(rows)})`)];
