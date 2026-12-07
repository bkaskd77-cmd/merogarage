import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

/**
 * Makes an A4 PDF on the phone and opens the share sheet (or the print dialog). The PDF is written into the app's own
 * cache folder under a readable name, because the share sheet may not read the printer's temporary file
 * (Expo Go: "Not allowed to read file under given URL").
 */
export async function sharePdf(html: string, fileName: string, dialogTitle: string) {
  const { base64 } = await Print.printToFileAsync({ html, width: 595, height: 842, base64: true }); // A4 at 72 PPI
  if (!base64) throw new Error("pdf_failed");
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(base64, { encoding: "base64" });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle });
  } else {
    await Print.printAsync({ uri: file.uri });
  }
}
