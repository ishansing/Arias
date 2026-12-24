// Built-in catalog. To add an entry: drop the image in assets/backgrounds/ (or stamps/),
// add one import and one row here, then generate its thumbnail (bun scripts/make-thumbnails.ts).
import alpineLake from "./assets/backgrounds/alpine-lake.jpg";
import rockyAlpinePeak from "./assets/backgrounds/rocky-alpine-peak.jpg";
import lakesideCabin from "./assets/backgrounds/lakeside-cabin.jpg";
import stormyBisonStream from "./assets/backgrounds/stormy-bison-stream.jpg";
import bridgeSailboats from "./assets/backgrounds/bridge-sailboats.jpg";
import dryHills from "./assets/backgrounds/dry-hills.jpg";
import waterLilies from "./assets/backgrounds/water-lilies.jpg";
import pastureSheep from "./assets/backgrounds/pasture-sheep.jpg";
import rockyGorge from "./assets/backgrounds/rocky-gorge.jpg";
import turquoiseLake from "./assets/backgrounds/turquoise-lake.jpg";
import riversideVillage from "./assets/backgrounds/riverside-village.jpg";
import stormyWilderness from "./assets/backgrounds/stormy-wilderness.jpg";
import nightFort from "./assets/backgrounds/night-fort.jpg";
import castleRiver from "./assets/backgrounds/castle-river.jpg";
import forestGrotto from "./assets/backgrounds/forest-grotto.jpg";
import bearStamp from "./assets/stamps/bear-stamp.jpg";
import goldenRetriever from "./assets/stamps/golden-retriever.jpg";
import otter from "./assets/stamps/otter.jpg";
import penguinCloseup from "./assets/stamps/penguin-closeup.jpg";
import penguinStanding from "./assets/stamps/penguin-standing.jpg";
import kangaroo from "./assets/stamps/kangaroo.jpg";
import blackKitten from "./assets/stamps/black-kitten.jpg";
import whiteKitten from "./assets/stamps/white-kitten.jpg";
import polarBearCub from "./assets/stamps/polar-bear-cub.jpg";
import hamster from "./assets/stamps/hamster.jpg";
import fox from "./assets/stamps/fox.jpg";
import rabbit from "./assets/stamps/rabbit.jpg";
import koala from "./assets/stamps/koala.jpg";
import husky from "./assets/stamps/husky.jpg";
import bearOnScooter from "./assets/stamps/bear-on-scooter.jpg";
import smokingPolarBear from "./assets/stamps/smoking-polar-bear.jpg";
import blackBearCub from "./assets/stamps/black-bear-cub.jpg";
import foxInSnow from "./assets/stamps/fox-in-snow.jpg";
import tigerCub from "./assets/stamps/tiger-cub.jpg";
import tabbyKitten from "./assets/stamps/tabby-kitten.jpg";

export const BACKGROUNDS = [
  { id: "alpine-lake", label: "Alpine lake", src: alpineLake },
  { id: "rocky-alpine-peak", label: "Rocky alpine peak", src: rockyAlpinePeak },
  { id: "lakeside-cabin", label: "Lakeside cabin", src: lakesideCabin },
  {
    id: "stormy-bison-stream",
    label: "Stormy bison stream",
    src: stormyBisonStream,
  },
  {
    id: "bridge-sailboats",
    label: "Bridge and sailboats",
    src: bridgeSailboats,
  },
  { id: "dry-hills", label: "Dry hills", src: dryHills },
  { id: "water-lilies", label: "Water lilies", src: waterLilies },
  { id: "pasture-sheep", label: "Pasture sheep", src: pastureSheep },
  { id: "rocky-gorge", label: "Rocky gorge", src: rockyGorge },
  { id: "turquoise-lake", label: "Turquoise lake", src: turquoiseLake },
  {
    id: "riverside-village",
    label: "Riverside village",
    src: riversideVillage,
  },
  {
    id: "stormy-wilderness",
    label: "Stormy wilderness",
    src: stormyWilderness,
  },
  { id: "night-fort", label: "Night fort", src: nightFort },
  { id: "castle-river", label: "Castle river", src: castleRiver },
  { id: "forest-grotto", label: "Forest grotto", src: forestGrotto },
];

export const LANDING_BACKGROUND = stormyBisonStream;

export const STAMPS = [
  { id: "bear-stamp", label: "Bear", src: bearStamp },
  { id: "golden-retriever", label: "Golden retriever", src: goldenRetriever },
  { id: "otter", label: "Otter", src: otter },
  { id: "penguin-closeup", label: "Penguin close-up", src: penguinCloseup },
  { id: "penguin-standing", label: "Penguin standing", src: penguinStanding },
  { id: "kangaroo", label: "Kangaroo", src: kangaroo },
  { id: "black-kitten", label: "Black kitten", src: blackKitten },
  { id: "white-kitten", label: "White kitten", src: whiteKitten },
  { id: "polar-bear-cub", label: "Polar bear cub", src: polarBearCub },
  { id: "hamster", label: "Hamster", src: hamster },
  { id: "fox", label: "Fox", src: fox },
  { id: "rabbit", label: "Rabbit", src: rabbit },
  { id: "koala", label: "Koala", src: koala },
  { id: "husky", label: "Husky", src: husky },
  { id: "bear-on-scooter", label: "Bear on a scooter", src: bearOnScooter },
  {
    id: "smoking-polar-bear",
    label: "Smoking polar bear",
    src: smokingPolarBear,
  },
  { id: "black-bear-cub", label: "Black bear cub", src: blackBearCub },
  { id: "fox-in-snow", label: "Fox in snow", src: foxInSnow },
  { id: "tiger-cub", label: "Tiger cub", src: tigerCub },
  { id: "tabby-kitten", label: "Tabby kitten", src: tabbyKitten },
];
