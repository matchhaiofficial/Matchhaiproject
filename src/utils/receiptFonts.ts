import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { Inter_400Regular } from "@expo-google-fonts/inter";
import { Montserrat_600SemiBold } from "@expo-google-fonts/montserrat";

async function fontAsDataUri(moduleId: number) {
  const asset = Asset.fromModule(moduleId);
  await asset.downloadAsync();
  if (!asset.localUri) return null;
  const base64 = await FileSystem.readAsStringAsync(asset.localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return `data:font/ttf;base64,${base64}`;
}

/** Embed bundled fonts so Expo Print does not depend on network font loading. */
export async function getReceiptFontFaceCss() {
  const [inter, montserrat] = await Promise.all([
    fontAsDataUri(Inter_400Regular),
    fontAsDataUri(Montserrat_600SemiBold),
  ]);
  return [
    inter ? `@font-face{font-family:Inter;src:url('${inter}') format('truetype');font-weight:400;font-style:normal}` : "",
    montserrat ? `@font-face{font-family:Montserrat;src:url('${montserrat}') format('truetype');font-weight:600;font-style:normal}` : "",
  ].join("");
}
