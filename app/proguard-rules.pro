# FFmpeg (jellyfin media3): la librería y media3 ya traen sus reglas (nombres JNI, el método que llama el código nativo
# y el constructor que DefaultRenderersFactory crea por reflexión). Solo se asegura esa clase, que se busca por nombre;
# antes «-keep class androidx.media3.decoder.ffmpeg.** { *; }» conservaba todo el paquete y Play Console lo marcaba
# (R8: más memoria y menos rendimiento)
-keep class androidx.media3.decoder.ffmpeg.FfmpegAudioRenderer { <init>(...); }
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
