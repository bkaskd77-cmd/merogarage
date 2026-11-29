import { MAX_PHOTOS_PER_JOB, type JobStatus } from "@garage/core";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { errorKey } from "../lib/errors";
import { deleteJobPhoto, listJobPhotos, pickPhoto, uploadJobPhoto, type JobPhoto } from "../lib/photos";
import { Button, Card, CardHeader, colors, Note } from "../ui/kit";
import { Icon } from "../ui/icons";
import { fonts } from "../ui/theme";

/** Photos on the job card: thumbnails, add from camera or gallery, view full size, delete. */
export function JobPhotos({ job }: { job: { id: string; org_id: string; status: JobStatus } }) {
  const { t } = useTranslation();
  const [photos, setPhotos] = useState<JobPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<JobPhoto | null>(null);

  const reload = useCallback(async () => {
    try {
      setPhotos(await listJobPhotos(job.id));
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }, [job.id, t]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const take = async (source: "camera" | "library") => {
    setError(null);
    try {
      const picked = await pickPhoto(source);
      if (picked === "denied") return setError(t("errors.camera_permission"));
      if (!picked) return;
      setBusy(true);
      await uploadJobPhoto(job, picked);
      await reload();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  const add = () =>
    Alert.alert(t("job.addPhoto"), undefined, [
      { text: t("job.camera"), onPress: () => void take("camera") },
      { text: t("job.gallery"), onPress: () => void take("library") },
      { text: t("common.cancel"), style: "cancel" },
    ]);

  const remove = (p: JobPhoto) =>
    Alert.alert(t("job.deletePhoto"), t("job.deletePhotoConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.yes"),
        style: "destructive",
        onPress: () => {
          setViewing(null);
          deleteJobPhoto(p)
            .then(reload)
            .catch((e) => setError(t(errorKey(e))));
        },
      },
    ]);

  const canAdd = job.status !== "cancelled" && photos.length < MAX_PHOTOS_PER_JOB;

  return (
    <Card>
      <CardHeader title={t("job.photos")} />
      {photos.length === 0 && !canAdd ? <Note>{t("job.noPhotos")}</Note> : null}
      <View style={s.grid}>
        {photos.map((p) => (
          <Pressable key={p.id} onPress={() => setViewing(p)} accessibilityRole="imagebutton" accessibilityLabel={t(`job.photoKinds.${p.kind}`)}>
            {p.url ? <Image source={{ uri: p.url }} style={s.thumb} /> : <View style={[s.thumb, s.missing]} />}
            <Text style={s.caption}>{t(`job.photoKinds.${p.kind}`)}</Text>
          </Pressable>
        ))}
        {canAdd && !busy ? (
          <Pressable onPress={add} accessibilityRole="button" accessibilityLabel={t("job.addPhoto")} style={({ pressed }) => [s.thumb, s.add, pressed && { opacity: 0.7 }]}>
            <Icon name="camera" color={colors.muted} size={26} />
          </Pressable>
        ) : null}
      </View>
      {busy ? <Note>{t("job.uploading")}</Note> : null}
      {error ? <Note tone="danger">{error}</Note> : null}

      <Modal visible={!!viewing} animationType="fade" onRequestClose={() => setViewing(null)}>
        <SafeAreaView style={s.viewer}>
          {viewing?.url ? <Image source={{ uri: viewing.url }} style={s.full} resizeMode="contain" /> : null}
          <View style={s.viewerBar}>
            <View style={{ flex: 1 }}>{viewing ? <Button variant="outline" title={t("job.deletePhoto")} onPress={() => remove(viewing)} /> : null}</View>
            <View style={{ flex: 1 }}>
              <Button title={t("job.close")} onPress={() => setViewing(null)} />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </Card>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  thumb: { width: 88, height: 88, borderRadius: 12, backgroundColor: colors.line },
  missing: { borderWidth: 1, borderColor: colors.border },
  add: { borderWidth: 1.5, borderStyle: "dashed", borderColor: "#9AAAA2", backgroundColor: "transparent", alignItems: "center", justifyContent: "center" },
  caption: { fontFamily: fonts.regular, fontSize: 13, color: colors.muted, textAlign: "center", marginTop: 2 },
  viewer: { flex: 1, backgroundColor: "#000" },
  full: { flex: 1, width: "100%" },
  viewerBar: { flexDirection: "row", gap: 10, padding: 12, backgroundColor: colors.card },
});
