"""Pruebas de scripts/rewind.py (sin red, sin ffmpeg).

Se comprueba lo que no depende de Internet: la lectura de `js/spots.js`, la
selección de cámaras, la hora de Madrid (con y sin base de datos IANA), el
formato de nombres y URLs, la poda del índice y la rosa de los vientos.

    python -m unittest scripts.test_rewind
"""

import json
import math
import os
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
import urllib.error
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from scripts import rewind  # noqa: E402


def _webcams_activas(*args, **kwargs):
    """webcams.json con todas las cámaras activas.

    El verificador automático de webcams apaga cámaras en `webcams.json` cuando
    fallan; las pruebas no deben depender de ese estado cambiante.
    """
    return [dict(c, enabled=True) for c in _leer_webcams_real(*args, **kwargs)]


_leer_webcams_real = rewind.leer_webcams

# Valores reales sacados de `node` con el SPOTS de js/spots.js.
SEA_LAT_LON_ESPERADO = {
    "Planetario": (39.976, 0.0419),
    "Piramides": (40.0067, 0.0512),
    "Voramar": (40.0446, 0.0910),
    "Heliopolis": (40.0222, 0.0602),
    "MorroGos": (40.0928, 0.1640),
    "Renega": (40.0518, 0.1289),
    "Gurugu": (40.0039, 0.0498),
}


class TestLeerSpots(unittest.TestCase):
    def setUp(self):
        self.spots = rewind.leer_spots()

    def test_todos_los_spots_del_catalogo(self):
        self.assertEqual(len(self.spots), 14)
        for spot_id in ("Planetario", "Piramides", "Voramar", "MorroGos", "Renega"):
            self.assertIn(spot_id, self.spots)

    def test_punto_de_mar_igual_que_javascript(self):
        for spot_id, (sea_lat, sea_lon) in SEA_LAT_LON_ESPERADO.items():
            self.assertAlmostEqual(self.spots[spot_id]["seaLat"], sea_lat, places=4, msg=spot_id)
            self.assertAlmostEqual(self.spots[spot_id]["seaLon"], sea_lon, places=4, msg=spot_id)

    def test_el_punto_de_mar_cae_al_mar(self):
        for spot in self.spots.values():
            self.assertGreater(abs(spot["seaLon"] - spot["lon"]), 0.0)
            self.assertLessEqual(abs(spot["seaLon"] - spot["lon"]), 0.02)

    def test_nombres_con_tilde(self):
        self.assertEqual(self.spots["Piramides"]["name"], "Pirámides")
        self.assertEqual(self.spots["Heliopolis"]["name"], "Heliópolis")
        self.assertEqual(self.spots["Renega"]["name"], "La Renegà")


class TestSeleccionCamaras(unittest.TestCase):
    def setUp(self):
        self.webcams = _webcams_activas()

    def test_solo_las_tres_areas_pedidas(self):
        cams = rewind.camaras_rewind(self.webcams)
        self.assertEqual(
            sorted(c["id"] for c in cams),
            ["cv-benicassim-vela-hls", "cv-oropesa-hls", "cv_grao_castellon", "voramar-axis-cam1"],
        )

    def test_descarta_jpg_iframe_y_otros_servidores(self):
        for cam in rewind.camaras_rewind(self.webcams):
            if cam["id"] == "voramar-axis-cam1":
                self.assertEqual(cam["embedType"], "mjpeg")  # principal de Voramar
                continue
            self.assertEqual(cam["embedType"], "hls")
            self.assertIn("streaming.comunitatvalenciana.com", cam["embedUrl"])

    def test_cobertura_de_spots(self):
        cams = {c["id"]: c for c in rewind.camaras_rewind(self.webcams)}
        # Gurugu entra: su cámara lo cubre y estaba fuera de SPOTS_CON_CAMARA, así
        # que el spot quedaba sin clips en el índice y "Ver cómo rompía" salía
        # vacío justo en uno de los tres beaches del Grao.
        self.assertEqual(
            cams["cv_grao_castellon"]["spotsCubiertos"], ["Piramides", "Gurugu"]
        )
        self.assertEqual(cams["cv-benicassim-vela-hls"]["spotsCubiertos"], ["Heliopolis"])
        # La cámara oficial HLS de Oropesa cubre La Concha y Morro de Gos.
        self.assertEqual(cams["cv-oropesa-hls"]["spotsCubiertos"], ["MorroGos", "Concha"])

    def test_no_toma_camaras_deshabilitadas(self):
        cams = rewind.camaras_rewind(self.webcams)
        for cam in cams:
            self.assertNotEqual(cam.get("enabled"), False)

    def test_filtro_por_spots(self):
        cams = rewind.camaras_rewind(self.webcams, ["Concha"])
        self.assertEqual([c["id"] for c in cams], ["cv-oropesa-hls"])


class TestHoraDeMadrid(unittest.TestCase):
    def test_verano_e_invierno_con_respaldo_sin_base_de_datos(self):
        cet = rewind._MadridCET()
        verano = datetime(2026, 7, 15, 12, 0)
        invierno = datetime(2026, 1, 15, 12, 0)
        self.assertEqual(cet.utcoffset(verano), timedelta(hours=2))
        self.assertEqual(cet.dst(verano), timedelta(hours=1))
        self.assertEqual(cet.utcoffset(invierno), timedelta(hours=1))
        self.assertEqual(cet.dst(invierno), timedelta(0))

    def test_cambio_de_hora_en_los_ultimos_domingos(self):
        cet = rewind._MadridCET()
        # 29/03/2026 y 25/10/2026 son los últimos domingos: el cambio es a la 01:00 UTC.
        cambios = (
            (datetime(2026, 3, 29, 0, 30), "2026-03-29T01:30:00+01:00"),
            (datetime(2026, 3, 29, 1, 30), "2026-03-29T03:30:00+02:00"),  # 02:30 no existe
            (datetime(2026, 10, 25, 0, 30), "2026-10-25T02:30:00+02:00"),
            (datetime(2026, 10, 25, 1, 30), "2026-10-25T02:30:00+01:00"),  # hora repetida
        )
        for utc, esperado in cambios:
            with self.subTest(utc=utc):
                marca = utc.replace(tzinfo=timezone.utc)
                self.assertEqual(marca.astimezone(cet).isoformat(timespec="seconds"), esperado)

    def test_ultimo_domingo(self):
        self.assertEqual(rewind._ultimo_domingo(2026, 3), 29)
        self.assertEqual(rewind._ultimo_domingo(2026, 10), 25)

    def test_coincide_con_zoneinfo_cuando_esta_disponible(self):
        try:
            from zoneinfo import ZoneInfo

            oficial = ZoneInfo("Europe/Madrid")
        except Exception:
            self.skipTest("sin base de datos IANA en esta máquina")
        cet = rewind._MadridCET()
        instantes = (
            datetime(2026, 1, 15, 8, 0), datetime(2026, 3, 29, 0, 30), datetime(2026, 3, 29, 1, 30),
            datetime(2026, 6, 1, 12, 0), datetime(2026, 10, 25, 1, 30), datetime(2026, 12, 31, 23, 59),
        )
        for utc in instantes:
            with self.subTest(utc=utc):
                marca = utc.replace(tzinfo=timezone.utc)
                con_oficial = marca.astimezone(oficial)
                con_respaldo = marca.astimezone(cet)
                self.assertEqual(con_oficial.utcoffset(), con_respaldo.utcoffset())
                self.assertEqual(con_oficial.replace(tzinfo=None), con_respaldo.replace(tzinfo=None))

    def test_iso_local_con_el_respaldo_sin_base_de_datos(self):
        try:
            from zoneinfo import ZoneInfo

            oficial = ZoneInfo("Europe/Madrid")
        except Exception:
            self.skipTest("sin base de datos IANA en esta máquina")
        original = rewind.zona_madrid
        rewind.zona_madrid = rewind._MadridCET
        try:
            for utc in (
                datetime(2026, 1, 15, 12, 0), datetime(2026, 3, 29, 1, 30),
                datetime(2026, 7, 15, 20, 54), datetime(2026, 10, 25, 1, 30),
            ):
                with self.subTest(utc=utc):
                    marca = utc.replace(tzinfo=timezone.utc)
                    esperado = marca.astimezone(oficial).isoformat(timespec="seconds")
                    self.assertEqual(rewind.iso_local(marca), esperado)
        finally:
            rewind.zona_madrid = original

    def test_iso_local_y_texto(self):
        momento = datetime(2026, 9, 29, 21, 54, tzinfo=timezone.utc)
        self.assertEqual(rewind.iso_local(momento), "2026-09-29T23:54:00+02:00")
        self.assertEqual(rewind.texto_local(momento), "2026-09-29 23:54")
        invierno = datetime(2026, 1, 15, 12, 0, tzinfo=timezone.utc)
        self.assertEqual(rewind.iso_local(invierno), "2026-01-15T13:00:00+01:00")

    def test_horas_de_luz(self):
        momento = datetime(2026, 9, 29, 8, 0)
        self.assertTrue(rewind.ahora_madrid_horas_validas(momento))
        self.assertTrue(rewind.ahora_madrid_horas_validas(momento.replace(hour=20)))
        self.assertFalse(rewind.ahora_madrid_horas_validas(momento.replace(hour=7)))
        self.assertFalse(rewind.ahora_madrid_horas_validas(momento.replace(hour=21)))


class TestNombresYUrls(unittest.TestCase):
    def setUp(self):
        self.momento = rewind.ahora_madrid()

    def test_nombre_de_clip_sin_acentos(self):
        nombre = rewind.etiqueta_clip("Planetario", self.momento)
        self.assertRegex(nombre, r"^rewind_Planetario_\d{8}-\d{4}\.mp4$")
        self.assertTrue(nombre.isascii())

    def test_tag_de_release_mensual(self):
        self.assertEqual(rewind.etiqueta_release(datetime(2026, 9, 1, 12, 0)), "rewinds-2026-09")
        self.assertEqual(rewind.etiqueta_release(datetime(2026, 12, 31, 12, 0)), "rewinds-2026-12")

    def test_url_de_descarga(self):
        url = rewind.url_descarga("Joorcs96/MeteoSurf_Cs", "rewinds-2026-09", "rewind_Piramides_20260929-2354.mp4")
        self.assertEqual(
            url,
            "https://github.com/Joorcs96/MeteoSurf_Cs/releases/download/rewinds-2026-09/"
            "rewind_Piramides_20260929-2354.mp4",
        )


class TestRosaDeVientos(unittest.TestCase):
    def test_las_dieciseis_ruedas(self):
        esperado = {
            0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SO", 270: "O", 315: "NO",
            23: "NNE", 68: "ENE", 112: "ESE", 157: "SSE", 202: "SSO", 248: "OSO", 293: "ONO", 338: "NNO",
        }
        for grados, texto in esperado.items():
            self.assertEqual(rewind.rosa(grados), texto, msg=str(grados))

    def test_redondeo_y_nulos(self):
        self.assertEqual(rewind.rosa(359.9), "N")
        self.assertEqual(rewind.rosa(360), "N")
        self.assertIsNone(rewind.rosa(None))


class TestIndice(unittest.TestCase):
    def _entrada(self, spot, hora_iso, archivo="a.mp4"):
        return {
            "id": f"{spot}-{archivo}",
            "spot": spot,
            "camara": "cv_grao_castellon",
            "hora": hora_iso,
            "url": f"https://example.invalid/{archivo}",
            "archivo": archivo,
            "prevision": {"altura": 0.8, "periodo": 5.5, "direccion": 68, "viento": 10},
        }

    def test_indice_vacio_tiene_la_forma_acordada(self):
        indice = rewind.indice_vacio()
        self.assertEqual(indice["rewinds"], [])
        self.assertEqual(indice["timezone"], "Europe/Madrid")
        self.assertEqual(indice["dias"], 30)
        self.assertIsNone(indice["updatedAt"])

    def test_poda_por_antiguedad(self):
        ahora = rewind.ahora_utc()
        indice = {"rewinds": [
            self._entrada("Planetario", (ahora - timedelta(days=2)).isoformat(), "nuevo.mp4"),
            self._entrada("Planetario", (ahora - timedelta(days=29)).isoformat(), "justo.mp4"),
            self._entrada("Voramar", (ahora - timedelta(days=31)).isoformat(), "viejo.mp4"),
        ]}
        dentro, fuera = rewind.podar_indice(indice, 30)
        self.assertEqual([e["archivo"] for e in dentro], ["nuevo.mp4", "justo.mp4"])
        self.assertEqual([e["archivo"] for e in fuera], ["viejo.mp4"])

    def test_guardar_ordena_y_acepta_indice_plano(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "rewinds.json"
            indice = {"rewinds": [
                self._entrada("Planetario", "2026-09-20T10:00:00+02:00", "b.mp4"),
                self._entrada("Planetario", "2026-09-29T10:00:00+02:00", "a.mp4"),
            ]}
            rewind.guardar_indice(indice, ruta)
            leido = json.loads(ruta.read_text(encoding="utf-8"))
            self.assertEqual([e["archivo"] for e in leido["rewinds"]], ["a.mp4", "b.mp4"])

            plano = Path(tmp) / "plano.json"
            plano.write_text(json.dumps([self._entrada("Voramar", "2026-09-29T10:00:00+02:00")]),
                             encoding="utf-8")
            self.assertEqual(len(rewind.cargar_indice(plano)["rewinds"]), 1)

            roto = Path(tmp) / "roto.json"
            roto.write_text("{no es json", encoding="utf-8")
            self.assertEqual(rewind.cargar_indice(roto)["rewinds"], [])

    def test_guardar_deduplica_el_mismo_clip(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "rewinds.json"
            indice = {"rewinds": [
                self._entrada("Planetario", "2026-09-29T10:00:00+02:00", "a.mp4"),
                self._entrada("Piramides", "2026-09-29T10:00:00+02:00", "a.mp4"),  # otro spot, mismo clip
                self._entrada("Planetario", "2026-09-29T09:00:00+02:00", "a.mp4"),  # repetida
            ]}
            rewind.guardar_indice(indice, ruta)
            leido = json.loads(ruta.read_text(encoding="utf-8"))
            self.assertEqual([e["spot"] for e in leido["rewinds"]], ["Planetario", "Piramides"])

    def test_entrada_de_indice_lleva_todo_lo_pedido(self):
        spot = rewind.leer_spots()["Planetario"]
        cam = {"id": "cv_grao_castellon", "name": "El Grao", "short": "El Grao CV",
               "credit": "Turisme Comunitat Valenciana"}
        prevision = {"altura": 0.8, "periodo": 5.5, "direccion": 68, "direccionTxt": "ENE", "viento": 12}
        info = {"duracion": 20.0, "bytes": 431392, "ancho": 854, "alto": 480}
        momento = datetime(2026, 9, 29, 21, 54, tzinfo=timezone.utc)
        entrada = rewind.entrada_indice(
            spot, cam, prevision, info, momento, "rewind_Planetario_20260929-2354.mp4",
            "rewinds-2026-09",
            "https://github.com/Joorcs96/MeteoSurf_Cs/releases/download/rewinds-2026-09/x.mp4",
        )
        for clave in ("spot", "camara", "hora", "url", "prevision"):
            self.assertIn(clave, entrada)
        self.assertEqual(entrada["spot"], "Planetario")
        self.assertEqual(entrada["hora"], "2026-09-29T23:54:00+02:00")
        self.assertEqual(entrada["horaLocal"], "2026-09-29 23:54")
        self.assertEqual(entrada["prevision"], prevision)
        self.assertEqual(entrada["credito"], "Turisme Comunitat Valenciana")


class TestUmbral(unittest.TestCase):
    def test_umbral_de_oleaje(self):
        self.assertTrue(rewind.supera_umbral({"altura": 0.5}, 0.5))
        self.assertTrue(rewind.supera_umbral({"altura": 1.2}, 0.5))
        self.assertFalse(rewind.supera_umbral({"altura": 0.49}, 0.5))
        self.assertFalse(rewind.supera_umbral({"altura": None}, 0.5))
        self.assertFalse(rewind.supera_umbral({}, 0.5))


class TestAyudas(unittest.TestCase):
    def test_url_absoluta(self):
        base = "https://streaming.comunitatvalenciana.com/webcam/GraodeCastellon/"
        self.assertEqual(
            rewind.url_absoluta(base, "media_w1_1805.ts"),
            base + "media_w1_1805.ts",
        )
        self.assertEqual(
            rewind.url_absoluta(base, "/webcam/otro/playlist.m3u8"),
            "https://streaming.comunitatvalenciana.com/webcam/otro/playlist.m3u8",
        )
        self.assertEqual(
            rewind.url_absoluta(base, "https://otro.example/x.m3u8"),
            "https://otro.example/x.m3u8",
        )

    def test_playlist_y_segmentos_con_playlist_falsa(self):
        maestro = "https://ejemplo.invalid/webcam/X/playlist.m3u8"
        prefijo = maestro.rsplit("/", 1)[0] + "/"
        variantes = {
            maestro: "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=2560x1440\nchunklist_a.m3u8\n"
                     "#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=640x360\nchunklist_b.m3u8\n",
            prefijo + "chunklist_b.m3u8":
                "#EXTM3U\n#EXT-X-TARGETDURATION:11\n"
                "#EXTINF:10.0,\nmedia_b_1.ts\n#EXTINF:10.0,\nmedia_b_2.ts\n#EXTINF:9.9,\nmedia_b_3.ts\n",
        }
        original = rewind._texto
        rewind._texto = lambda url: variantes[url]
        try:
            self.assertEqual(
                rewind.sub_playlist(maestro),
                prefijo + "chunklist_b.m3u8",  # la variante de menos ancho de banda
            )
            # Con material de sobra, coge los segmentos más recientes a partir de 24 s (20 * 1,2).
            self.assertEqual(
                rewind.segmentos_recientes(maestro, 20),
                [prefijo + "media_b_1.ts", prefijo + "media_b_2.ts", prefijo + "media_b_3.ts"],
            )
            # Con 10 s solo necesita los dos últimos (19,9 s >= 12 s).
            self.assertEqual(
                rewind.segmentos_recientes(maestro, 10),
                [prefijo + "media_b_2.ts", prefijo + "media_b_3.ts"],
            )
            # Si no hay material suficiente, se lo lleva todo antes que inventarse nada.
            self.assertEqual(len(rewind.segmentos_recientes(maestro, 40)), 3)
            self.assertEqual(rewind.segmentos_recientes(maestro, 40)[-1], prefijo + "media_b_3.ts")
        finally:
            rewind._texto = original

    def test_playlist_sin_variantes_se_usa_la_misma(self):
        maestro = "https://ejemplo.invalid/webcam/X/playlist.m3u8"
        original = rewind._texto
        rewind._texto = lambda url: "#EXTM3U\n#EXT-X-TARGETDURATION:10\n"
        try:
            self.assertEqual(rewind.sub_playlist(maestro), maestro)
        finally:
            rewind._texto = original

    def test_ficha_json_se_escribe_en_utf8(self):
        with tempfile.TemporaryDirectory() as tmp:
            clip = Path(tmp) / "rewind_Planetario_20260929-2354.mp4"
            clip.write_bytes(b"x")
            ficha = rewind.guardar_ficha(clip, {"prevision": {"Piramides": {"altura": 0.7}},
                                                "camara": {"nombre": "El Grao de Castellón"}})
            self.assertEqual(ficha.name, "rewind_Planetario_20260929-2354.json")
            texto = ficha.read_text(encoding="utf-8")
            self.assertIn("Castellón", texto)
            self.assertEqual(json.loads(texto)["prevision"]["Piramides"]["altura"], 0.7)

    def test_comprobar_clip_detecta_problemas(self):
        bien = {"codec": "h264", "audio": False, "alto": 480, "duracion": 20.0, "bytes": 400000}
        self.assertIsNone(rewind.comprobar_clip(bien, 20))
        self.assertIn("audio", rewind.comprobar_clip(dict(bien, audio=True), 20))
        self.assertIn("h264", rewind.comprobar_clip(dict(bien, codec="vp9"), 20))
        self.assertIn("720", rewind.comprobar_clip(dict(bien, alto=1080), 20))
        self.assertIn("s de 20", rewind.comprobar_clip(dict(bien, duracion=12.0), 20))


class TestDescarga(unittest.TestCase):
    """`descargar_bruto`: ffmpeg primero, respaldo con segmentos y reintentos."""

    def setUp(self):
        self.original = {
            "grabar_directo": rewind.grabar_directo,
            "segmentos_recientes": rewind.segmentos_recientes,
            "descargar_segmentos": rewind.descargar_segmentos,
            "sleep": rewind.time.sleep,
        }
        self.espera = []
        rewind.time.sleep = self.espera.append

    def tearDown(self):
        rewind.grabar_directo = self.original["grabar_directo"]
        rewind.segmentos_recientes = self.original["segmentos_recientes"]
        rewind.descargar_segmentos = self.original["descargar_segmentos"]
        rewind.time.sleep = self.original["sleep"]

    def test_usa_ffmpeg_cuando_puede(self):
        llamadas = []

        def directo(url, salida, duracion):
            llamadas.append("ffmpeg")
            salida.write_bytes(b"x" * 200_000)
            return True

        rewind.grabar_directo = directo
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "clip.grab.ts"
            rewind.descargar_bruto("https://x/playlist.m3u8", destino, 20)
            self.assertEqual(llamadas, ["ffmpeg"])
            self.assertEqual(self.espera, [])

    def test_respaldo_con_segmentos(self):
        rewind.grabar_directo = lambda url, salida, duracion: False
        rewind.segmentos_recientes = lambda url, duracion: ["https://x/a.ts", "https://x/b.ts"]
        descargados = {}

        def manual(urls, destino):
            descargados["urls"] = list(urls)
            destino.write_bytes(b"y" * 200_000)
            return 200_000

        rewind.descargar_segmentos = manual
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "clip.grab.ts"
            rewind.descargar_bruto("https://x/playlist.m3u8", destino, 20)
            self.assertEqual(descargados["urls"], ["https://x/a.ts", "https://x/b.ts"])
            self.assertEqual(self.espera, [])

    def test_reintenta_antes_de_rendirse(self):
        intentos = {"n": 0}

        def directo(url, salida, duracion):
            intentos["n"] += 1
            if intentos["n"] < 2:  # el canal está re-publicándose un momento
                return False
            salida.write_bytes(b"z" * 200_000)
            return True

        rewind.grabar_directo = directo
        rewind.segmentos_recientes = lambda url, duracion: []
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "clip.grab.ts"
            rewind.descargar_bruto("https://x/playlist.m3u8", destino, 20)
        self.assertEqual(intentos["n"], 2)
        self.assertEqual(self.espera, [5])

    def test_sale_con_error_si_no_hay_forma(self):
        intentos = {"n": 0}

        def directo(url, salida, duracion):
            intentos["n"] += 1
            return False

        rewind.grabar_directo = directo
        rewind.segmentos_recientes = lambda url, duracion: []

        def manual(urls, destino):
            destino.write_bytes(b"")  # segmentos vacíos
            return 0

        rewind.descargar_segmentos = manual
        with tempfile.TemporaryDirectory() as tmp:
            destino = Path(tmp) / "clip.grab.ts"
            with self.assertRaises(Exception):
                rewind.descargar_bruto("https://x/playlist.m3u8", destino, 20)
        self.assertEqual(intentos["n"], 3)
        self.assertEqual(self.espera, [5, 12])

    def test_descargar_segmentos_concatena_en_orden(self):
        original = rewind.urllib.request.urlopen
        pedidos = []

        class Falso:
            def __init__(self, datos):
                self.datos = datos

            def read(self):
                return self.datos

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

        def urlopen(req, timeout=None):
            pedidos.append(req.full_url)
            return Falso(f"contenido-{req.full_url}".encode("utf-8"))

        rewind.urllib.request.urlopen = urlopen
        try:
            with tempfile.TemporaryDirectory() as tmp:
                destino = Path(tmp) / "clip.ts"
                total = rewind.descargar_segmentos(["https://x/a.ts", "https://x/b.ts"], destino)
                self.assertEqual(total, len(destino.read_bytes()))
                self.assertEqual(pedidos, ["https://x/a.ts", "https://x/b.ts"])
                self.assertEqual(
                    destino.read_bytes(),
                    b"contenido-https://x/a.tscontenido-https://x/b.ts",
                )
        finally:
            rewind.urllib.request.urlopen = original


class TestReleases(unittest.TestCase):
    """Subida a la release del mes y borrado de lo que pasa de los 30 días."""

    def setUp(self):
        self.llamadas = []
        self.original = rewind.gh

    def tearDown(self):
        rewind.gh = self.original

    def _gh_falso(self, respuestas=None):
        def falso(args, check=True):
            self.llamadas.append(list(args))
            for clave in (" ".join(args[:2]), args[0]):
                if respuestas and clave in respuestas:
                    valor = respuestas[clave]
                    if isinstance(valor, Exception):
                        raise valor
                    return valor
            return ""
        rewind.gh = falso

    def test_asegurar_release_crea_la_que_falta(self):
        self._gh_falso({"release view": RuntimeError("no existe")})
        rewind.asegurar_release("Joorcs96/MeteoSurf_Cs", "rewinds-2026-09")
        comandos = [" ".join(c[:2]) for c in self.llamadas]
        self.assertEqual(comandos, ["release view", "release create"])
        self.assertIn("rewinds-2026-09", self.llamadas[1])
        self.assertIn("Turisme Comunitat Valenciana", self.llamadas[1][-1])

    def test_asegurar_release_no_recrea_la_existente(self):
        self._gh_falso({"release view": '{"tagName": "rewinds-2026-09"}'})
        rewind.asegurar_release("Joorcs96/MeteoSurf_Cs", "rewinds-2026-09")
        self.assertEqual([" ".join(c[:2]) for c in self.llamadas], ["release view"])

    def test_subir_clip_dry_run_no_toca_github(self):
        self._gh_falso({})
        with tempfile.TemporaryDirectory() as tmp:
            clip = Path(tmp) / "rewind_Planetario_20260929-2354.mp4"
            clip.write_bytes(b"x")
            self.assertTrue(rewind.subir_clip(clip, "Joorcs96/MeteoSurf_Cs", "rewinds-2026-09", True))
        self.assertEqual(self.llamadas, [])

    def _release(self, tag, activos, viejos):
        return {
            "tag_name": tag,
            "assets": [
                {"name": nombre, "created_at": momento.isoformat().replace("+00:00", "Z")}
                for nombre, momento in activos
            ] + [
                {"name": nombre, "created_at": momento.isoformat().replace("+00:00", "Z")}
                for nombre, momento in viejos
            ],
        }

    def test_borrado_de_assets_viejos(self):
        ahora = rewind.ahora_utc()
        payload = json.dumps([
            self._release(
                "rewinds-2026-09",
                [("recien.mp4", ahora - timedelta(days=2))],
                [("viejo.mp4", ahora - timedelta(days=31)), ("mas_viejo.mp4", ahora - timedelta(days=40))],
            ),
            self._release("rewinds-2026-07", [], [("todo_viejo.mp4", ahora - timedelta(days=45))]),
            self._release("v1.0.0", [], []),  # no es nuestra: ni se toca
        ])
        self._gh_falso({"api": payload})
        borrados = rewind.borrar_assets_viejos("Joorcs96/MeteoSurf_Cs", 30)
        self.assertEqual(sorted(borrados), [
            "rewinds-2026-07/todo_viejo.mp4",
            "rewinds-2026-09/mas_viejo.mp4",
            "rewinds-2026-09/viejo.mp4",
        ])
        llamadas = [" ".join(c) for c in self.llamadas]
        # La release que se queda vacía también se borra; las de otros tags no se tocan.
        self.assertIn("release delete rewinds-2026-07 --repo Joorcs96/MeteoSurf_Cs --yes --cleanup-tag",
                      llamadas)
        self.assertFalse([c for c in llamadas if c.startswith("release delete rewinds-2026-09")])
        self.assertFalse([c for c in llamadas if "v1.0.0" in c])

    def test_no_borra_nada_si_todo_es_reciente(self):
        ahora = rewind.ahora_utc()
        payload = json.dumps([
            self._release("rewinds-2026-10", [("a.mp4", ahora - timedelta(days=1)),
                                              ("b.mp4", ahora - timedelta(days=29))], []),
        ])
        self._gh_falso({"api": payload})
        self.assertEqual(rewind.borrar_assets_viejos("Joorcs96/MeteoSurf_Cs", 30), [])
        self.assertEqual([c for c in self.llamadas if c[0] == "release"], [])

    def test_borrado_en_dry_run_no_llama_a_github(self):
        ahora = rewind.ahora_utc()
        payload = json.dumps([
            self._release("rewinds-2026-08", [], [("viejo.mp4", ahora - timedelta(days=60))]),
        ])
        self._gh_falso({"api": payload})
        borrados = rewind.borrar_assets_viejos("Joorcs96/MeteoSurf_Cs", 30, dry_run=True)
        self.assertEqual(borrados, ["rewinds-2026-08/viejo.mp4"])
        self.assertEqual([c for c in self.llamadas if c[0] == "release"], [])


class TestMain(unittest.TestCase):
    """El guion completo: gate de horas, gate de oleaje y montaje del índice.

    Se sustituyen la hora, la previsión y la grabación; ni red ni ffmpeg.
    """

    MEDIODIA = datetime(2026, 9, 29, 12, 0, tzinfo=timezone.utc)  # 14:00 de Madrid
    NOCHE = datetime(2026, 9, 29, 3, 0, tzinfo=timezone.utc)  # 05:00 de Madrid

    def setUp(self):
        self.original = {
            "ahora_madrid": rewind.ahora_madrid,
            "prevision_spots": rewind.prevision_spots,
            "grabar_camara": rewind.grabar_camara,
            "leer_webcams": rewind.leer_webcams,
        }
        rewind.leer_webcams = _webcams_activas
        self.grabadas = []

    def tearDown(self):
        rewind.ahora_madrid = self.original["ahora_madrid"]
        rewind.prevision_spots = self.original["prevision_spots"]
        rewind.grabar_camara = self.original["grabar_camara"]
        rewind.leer_webcams = self.original["leer_webcams"]

    def _prevision(self, altura):
        def prevision_spots(ids, spots):
            return {
                sid: {"altura": altura, "periodo": 5.4, "direccion": 90, "direccionTxt": "E",
                      "viento": 8.0, "vientoDireccionTxt": "O"}
                for sid in dict.fromkeys(ids)
            }
        return prevision_spots

    def _grabacion_falsa(self, salida):
        def grabar_camara(cam, spots, prevision, args, momento):
            self.grabadas.append(cam["id"])
            clip = Path(args.salida) / f"rewind_{cam['spotsCubiertos'][0]}_x.mp4"
            clip.parent.mkdir(parents=True, exist_ok=True)
            clip.write_bytes(b"x" * 1000)
            info = {"duracion": 20.0, "bytes": 1000, "ancho": 854, "alto": 480}
            archivo = clip.name
            tag = rewind.etiqueta_release(momento)
            entradas = [
                rewind.entrada_indice(spots[sid], cam, prevision[sid], info, momento, archivo,
                                      tag, rewind.url_descarga("Joorcs96/MeteoSurf_Cs", tag, archivo))
                for sid in cam["spotsCubiertos"] if sid in prevision
            ]
            return clip, entradas
        return grabar_camara

    def _args(self, tmp, extra=()):
        return ["--salida", str(Path(tmp) / "clips"), "--indice", str(Path(tmp) / "rewinds.json"),
                *extra]

    def test_no_graba_de_nicho(self):
        with tempfile.TemporaryDirectory() as tmp:
            rewind.ahora_madrid = lambda: self.NOCHE.astimezone(rewind.zona_madrid())
            rewind.grabar_camara = self._grabacion_falsa(tmp)
            self.assertEqual(rewind.main(self._args(tmp)), 0)
            self.assertEqual(self.grabadas, [])
            self.assertFalse(Path(tmp, "rewinds.json").exists())

    def test_no_graba_sin_oleaje(self):
        with tempfile.TemporaryDirectory() as tmp:
            rewind.ahora_madrid = lambda: self.MEDIODIA.astimezone(rewind.zona_madrid())
            rewind.prevision_spots = self._prevision(0.3)
            rewind.grabar_camara = self._grabacion_falsa(tmp)
            self.assertEqual(rewind.main(self._args(tmp)), 0)
            # Sin oleaje solo se graban las cámaras principales de Voramar y Planetario.
            self.assertEqual(sorted(self.grabadas), ["voramar-axis-cam1"])

    def test_graba_las_tres_camaras_y_monta_el_indice(self):
        with tempfile.TemporaryDirectory() as tmp:
            rewind.ahora_madrid = lambda: self.MEDIODIA.astimezone(rewind.zona_madrid())
            rewind.prevision_spots = self._prevision(0.8)
            rewind.grabar_camara = self._grabacion_falsa(tmp)
            self.assertEqual(rewind.main(self._args(tmp)), 0)
            self.assertEqual(len(self.grabadas), 4)
            indice = json.loads(Path(tmp, "rewinds.json").read_text(encoding="utf-8"))
            self.assertEqual(len(indice["rewinds"]), 6)  # Grao cubre 2 spots, Oropesa 2 (MorroGos + Concha), Heliópolis 1, Voramar 1
            self.assertEqual(indice["timezone"], "Europe/Madrid")
            self.assertEqual(indice["updatedAt"], "2026-09-29T14:00:00+02:00")
            self.assertEqual(indice["dias"], 30)
            for entrada in indice["rewinds"]:
                self.assertEqual(entrada["release"], "rewinds-2026-09")
                self.assertIn("rewinds-2026-09", entrada["url"])
                self.assertEqual(entrada["prevision"]["altura"], 0.8)
                self.assertEqual(entrada["hora"], "2026-09-29T14:00:00+02:00")

    def test_filtro_de_camaras(self):
        with tempfile.TemporaryDirectory() as tmp:
            rewind.ahora_madrid = lambda: self.MEDIODIA.astimezone(rewind.zona_madrid())
            rewind.prevision_spots = self._prevision(0.8)
            rewind.grabar_camara = self._grabacion_falsa(tmp)
            self.assertEqual(rewind.main(self._args(tmp, ["--cameras", "cv-oropesa-hls"])), 0)
            self.assertEqual(self.grabadas, ["cv-oropesa-hls"])


class TestConsolaConTildes(unittest.TestCase):
    def test_el_script_arranca_y_saca_ayuda(self):
        raiz = Path(__file__).resolve().parent.parent
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        proc = subprocess.run(
            [sys.executable, str(raiz / "scripts" / "rewind.py"), "--help"],
            capture_output=True, text=True, encoding="utf-8", env=env, timeout=120,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn("data/rewinds.json", proc.stdout)

    def test_no_toca_los_archivos_del_frontend(self):
        raiz = Path(__file__).resolve().parent.parent
        fuente = (raiz / "scripts" / "rewind.py").read_text(encoding="utf-8")
        for prohibido in ("js/app.js", "css/app.css", "index.html", "js/spots.js"):
            self.assertNotIn(f'"{prohibido}"', fuente, msg=prohibido)


class TestPlanetarioSurfers(unittest.TestCase):
    def setUp(self):
        self.webcams = _webcams_activas()

    def test_camaras_rewind_incluir_surfers(self):
        cams = rewind.camaras_rewind(self.webcams, incluir_ipcamlive=True)
        ids = [c["id"] for c in cams]
        self.assertIn("surfers_castellon", ids)
        surfers = next(c for c in cams if c["id"] == "surfers_castellon")
        self.assertIn("Planetario", surfers["spotsCubiertos"])

    def test_resolver_ipcamlive_html(self):
        html_simulado = (
            "<html><script>var address = 'http://s169.ipcamlive.com/';"
            "var streamid = 'a9lxq1htsdj7j0vaz';</script></html>"
        )
        with unittest.mock.patch("urllib.request.urlopen") as mock_open:
            mock_resp = unittest.mock.MagicMock()
            mock_resp.read.return_value = html_simulado.encode("utf-8")
            mock_open.return_value.__enter__.return_value = mock_resp
            res = rewind.resolver_stream_ipcamlive("609a27d8a9c83")
            self.assertIsNotNone(res)
            self.assertEqual(res["streamid"], "a9lxq1htsdj7j0vaz")
            self.assertIn("https://s169.ipcamlive.com/streams/a9lxq1htsdj7j0vaz/stream.m3u8", res["hls"])

    def test_url_grabable_camara_surfers(self):
        cam = {
            "id": "surfers_castellon",
            "embedUrl": "https://g0.ipcamlive.com/player/player.php?alias=609a27d8a9c83",
        }
        with unittest.mock.patch("scripts.rewind.resolver_stream_ipcamlive") as mock_res:
            mock_res.return_value = {
                "hls": "https://s169.ipcamlive.com/streams/a9lxq1htsdj7j0vaz/stream.m3u8"
            }
            url = rewind.url_grabable_camara(cam)
            self.assertEqual(url, "https://s169.ipcamlive.com/streams/a9lxq1htsdj7j0vaz/stream.m3u8")


class TestCondicionesMediterraneas(unittest.TestCase):
    def test_planetario_ola_pequena_surfeable(self):
        # 0.38 m con terral flojo
        prev = {"altura": 0.38, "viento": 8.0, "vientoDireccionTxt": "O"}
        res = rewind.evaluar_condiciones_spot("Planetario", prev)
        self.assertTrue(res["surfeable"])
        self.assertEqual(res["razon"], "condiciones_surfeables_pequenas")
        self.assertTrue(res["es_pequena"])

    def test_planetario_plano_insuficiente(self):
        # 0.20 m: mar plato
        prev = {"altura": 0.20, "viento": 5.0, "vientoDireccionTxt": "NO"}
        res = rewind.evaluar_condiciones_spot("Planetario", prev)
        self.assertFalse(res["surfeable"])
        self.assertEqual(res["razon"], "mar_plano_o_viento_fuerte")

    def test_datos_ausentes_o_nulos(self):
        prev = {"altura": None, "viento": None}
        res = rewind.evaluar_condiciones_spot("Planetario", prev)
        self.assertFalse(res["surfeable"])
        self.assertEqual(res["razon"], "sin_datos_altura")

    def test_horas_de_noche_descartadas(self):
        momento_noche = datetime(2026, 10, 11, 4, 30, tzinfo=timezone.utc)
        self.assertFalse(rewind.ahora_madrid_horas_validas(momento_noche))
        momento_dia = datetime(2026, 10, 11, 11, 0, tzinfo=timezone.utc)
        self.assertTrue(rewind.ahora_madrid_horas_validas(momento_dia))


class TestDetectorCinematico(unittest.TestCase):
    def setUp(self):
        self.det = rewind.DetectorSurfCinematico(fps=5.0, escala_px_m=20.0)

    def test_filtro_negativo_boya(self):
        # Boya oscilando +/- 6 px alrededor de (100, 100)
        track = [
            {"t": i * 0.2, "x": 100 + 5 * math.sin(i * 0.5), "y": 100 + 4 * math.cos(i * 0.5)}
            for i in range(20)
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertEqual(res["tipo"], "boya")
        self.assertFalse(res["es_posible_ola"])

    def test_filtro_negativo_banista(self):
        # Bañista chapoteando a 2-3 km/h
        track = [
            {"t": i * 0.2, "x": 50 + (i % 3) * 2, "y": 200 + ((i + 1) % 4) * 2}
            for i in range(20)
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertIn(res["tipo"], ("boya", "banista"))
        self.assertFalse(res["es_posible_ola"])

    def test_filtro_negativo_nadador(self):
        # Nadador despacio a ~2.5 km/h
        track = [
            {"t": i * 0.2, "x": 100 + i * 2.5, "y": 150 + (i % 2) * 2}
            for i in range(20)
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertIn(res["tipo"], ("nadador", "surfista_espera"))
        self.assertFalse(res["es_posible_ola"])

    def test_filtro_negativo_surfista_en_espera(self):
        # Surfista sentado en el lineup con ligera deriva
        track = [
            {"t": i * 0.2, "x": 250 + i * 0.2, "y": 80 + i * 0.1}
            for i in range(20)
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertEqual(res["tipo"], "surfista_espera")
        self.assertFalse(res["es_posible_ola"])

    def test_filtro_negativo_espuma_efimera(self):
        track = [
            {"t": 0.0, "x": 150, "y": 120},
            {"t": 0.2, "x": 155, "y": 122},
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertFalse(res["es_posible_ola"])

    def test_positivo_candidato_posible_ola(self):
        # Surfista planeando en ola a 18 km/h durante 3 s
        track = [
            {"t": i * 0.2, "x": 100 + i * 20.0, "y": 150 + i * 3.0}
            for i in range(16)
        ]
        res = self.det.clasificar_trayectoria(track)
        self.assertEqual(res["tipo"], "posible_ola")
        self.assertTrue(res["es_posible_ola"])
        self.assertGreaterEqual(res["confianza"], 0.70)


class TestEsquemaHistoricoYEvidencia(unittest.TestCase):
    def test_esquema_completo_entrada(self):
        spot = {"id": "Planetario", "name": "Planetario"}
        cam = {"id": "surfers_castellon", "name": "Surfers Castellón", "credit": "Club Surfers"}
        prev = {"altura": 0.45, "periodo": 5.0, "direccion": 100, "viento": 8.0, "vientoDireccionTxt": "O"}
        info = {"duracion": 20.0, "bytes": 350000, "ancho": 854, "alto": 480}
        momento = datetime(2026, 10, 11, 8, 30, tzinfo=timezone.utc)
        entrada = rewind.entrada_indice(
            spot, cam, prev, info, momento, "clip.mp4", "release-2026-10", "https://example.com/clip.mp4"
        )
        self.assertEqual(entrada["spot"], "Planetario")
        self.assertIn("horaUtc", entrada)
        self.assertIn("horaLocal", entrada)
        self.assertEqual(entrada["horaUtc"], "2026-10-11T08:30:00Z")
        self.assertIn("razonCaptura", entrada)
        self.assertIn("calidadEvidencia", entrada)
        self.assertIn("deteccion", entrada)
        self.assertEqual(entrada["modeloHistorico"], "open-meteo")
        self.assertEqual(entrada["procedencia"], "open-meteo-marine+forecast")

    def test_registrar_evidencia_sesion(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            ruta = Path(tmpdir) / "sesiones.json"
            momento = datetime(2026, 10, 11, 9, 0, tzinfo=timezone.utc)
            reg = rewind.registrar_evidencia_sesion(
                "Planetario", momento, True, 4, "Buena sesión de olas pequeñas",
                prevision={"altura": 0.42}, ruta=ruta
            )
            self.assertTrue(reg["surfeado"])
            self.assertEqual(reg["ratingUsuario"], 4)
            self.assertTrue(ruta.exists())
            cargado = json.loads(ruta.read_text(encoding="utf-8"))
            self.assertEqual(len(cargado), 1)
            self.assertEqual(cargado[0]["spot"], "Planetario")


class TestPrevisionYGrafoDeCamaras(unittest.TestCase):
    """Regresiones del flujo que dejó vacío "Ver cómo rompía".

    El `return salida` se coló dentro del bucle de `prevision_spots` al fusionar
    la mejora de imágenes (0afa82a). Con eso solo se pedía previsión del primer
    spot de la lista, o sea MorroGos, y solo cv-oropesa-hls podía grabarse:
    Planetario, Pirámides, Gurugú, Voramar, Heliopolis y la webcam del club
    quedaban con cero clips en el índice.
    """

    def setUp(self):
        self.original = {
            "prevision_mar": rewind.prevision_mar,
            "prevision_viento": rewind.prevision_viento,
            "resolver_stream_ipcamlive": rewind.resolver_stream_ipcamlive,
        }

    def tearDown(self):
        rewind.prevision_mar = self.original["prevision_mar"]
        rewind.prevision_viento = self.original["prevision_viento"]
        rewind.resolver_stream_ipcamlive = self.original["resolver_stream_ipcamlive"]

    def test_pide_prevision_de_todos_los_spots_no_solo_el_primero(self):
        pedidos = []

        def prevision_mar(lat, lon):
            pedidos.append((lat, lon))
            return {"altura": 0.8, "periodo": 5.0, "direccion": 90, "direccionTxt": "E"}

        rewind.prevision_mar = prevision_mar
        rewind.prevision_viento = lambda lat, lon: {"viento": 8.0, "vientoDireccionTxt": "O"}
        spots = rewind.leer_spots()
        ids = ["MorroGos", "Renega", "Planetario", "Piramides", "Gurugu"]

        salida = rewind.prevision_spots(ids, spots)

        self.assertEqual(sorted(salida), sorted(ids))
        self.assertEqual(len(pedidos), len(ids))

    def test_una_api_caida_no_tumba_el_resto(self):
        def prevision_mar(lat, lon):
            raise RuntimeError("500 de Open-Meteo")

        rewind.prevision_mar = prevision_mar
        rewind.prevision_viento = lambda lat, lon: {"viento": 8.0, "vientoDireccionTxt": "O"}
        spots = rewind.leer_spots()

        salida = rewind.prevision_spots(["Planetario", "Voramar"], spots)

        # Si vuelve vacía, main() aborta con "no se pudo leer ninguna previsión".
        # Se comprueba que la excepción sale del bucle y no se propaga.
        self.assertEqual(salida, {})

    def test_planetario_solo_usa_la_camara_de_surfers(self):
        cams = rewind.camaras_rewind(rewind.leer_webcams(), incluir_ipcamlive=True)
        grao = [c["id"] for c in cams if "Planetario" in c["spotsCubiertos"]]
        # Planetario solo se graba con la cámara de Surfers.
        self.assertEqual(grao, ["surfers_castellon"])

    def test_sin_resolucion_de_ipcamlive_se_salta_en_vez_de_descargar_html(self):
        rewind.resolver_stream_ipcamlive = lambda *a, **k: None
        cam = {
            "id": "surfers_castellon",
            "embedUrl": "https://g0.ipcamlive.com/player/player.php?alias=609a27d8a9c83",
        }
        self.assertIsNone(rewind.url_grabable_camara(cam))

    def test_con_resolucion_devuelve_el_hls_y_no_el_player(self):
        rewind.resolver_stream_ipcamlive = lambda *a, **k: {
            "hls": "https://s169.ipcamlive.com/streams/a9l/streams/x/stream.m3u8",
        }
        cam = {
            "id": "surfers_castellon",
            "embedUrl": "https://g0.ipcamlive.com/player/player.php?alias=609a27d8a9c83",
        }
        self.assertTrue(rewind.url_grabable_camara(cam).endswith(".m3u8"))


class TestDeteccionHonestaDeArchivo(unittest.TestCase):
    """El muestreo por oleaje no puede afirmar que haya un surfista."""

    def test_por_oleaje_nunca_dice_posible_ola(self):
        for altura in (0.0, 0.2, 0.35, 0.9, 2.0):
            det = rewind.deteccion_por_oleaje("Planetario", {"altura": altura})
            self.assertFalse(det["es_posible_ola"])
            self.assertFalse(det["imagenAnalizada"])
            self.assertEqual(det["origen"], "altura_oleaje")
            self.assertIn("no se ha analizado la imagen", det["observaciones"])

    def test_sin_datos_de_oleaje_no_falla(self):
        det = rewind.deteccion_por_oleaje("Planetario", {})
        self.assertFalse(det["es_posible_ola"])
        self.assertIn("sin dato de oleaje", det["observaciones"])

    def test_la_entrada_del_indice_no_inventa_evidencia_de_surf(self):
        entrada = rewind.entrada_indice(
            {"id": "Planetario", "name": "Planetario"},
            {"id": "surfers_castellon", "name": "Surfers Castellón"},
            {"altura": 1.2, "periodo": 6.0, "direccion": 90},
            {"duracion": 20.0, "bytes": 1000, "ancho": 854, "alto": 480},
            datetime(2026, 10, 17, 8, 0, tzinfo=timezone.utc),
            "clip.mp4", "rewinds-2026-10", "https://example.com/clip.mp4",
        )
        self.assertFalse(entrada["deteccion"]["es_posible_ola"])
        self.assertFalse(entrada["deteccion"]["imagenAnalizada"])


class TestSesionesConfirmadas(unittest.TestCase):
    def test_apunta_al_fichero_versionado(self):
        self.assertEqual(rewind.SESIONES_PATH.name, "sesiones_confirmadas.json")


class TestReintentosOpenMeteo(unittest.TestCase):
    """El límite de Open-Meteo (429) se espera, pero sin agotar el tiempo del trabajo."""

    def setUp(self):
        parche = unittest.mock.patch.object(rewind, "_espera_acumulada", 0)
        parche.start()
        self.addCleanup(parche.stop)

    @staticmethod
    def _error(codigo):
        return urllib.error.HTTPError("https://x/", codigo, "error", {}, None)

    def test_reintenta_tras_un_429(self):
        bien = unittest.mock.MagicMock()
        bien.__enter__.return_value.read.return_value = b'{"ok": 1}'
        with unittest.mock.patch.object(rewind.urllib.request, "urlopen", side_effect=[self._error(429), bien]), \
                unittest.mock.patch.object(rewind.time, "sleep") as dormir:
            self.assertEqual(rewind._json_remoto("https://x/"), {"ok": 1})
        dormir.assert_called_once_with(rewind.ESPERAS_REINTENTO_S[0])

    def test_la_espera_total_tiene_tope(self):
        with unittest.mock.patch.object(rewind.urllib.request, "urlopen", side_effect=lambda *a, **k: (_ for _ in ()).throw(self._error(429))), \
                unittest.mock.patch.object(rewind.time, "sleep") as dormir:
            for _ in range(20):
                with self.assertRaises(urllib.error.HTTPError):
                    rewind._json_remoto("https://x/")
        self.assertLessEqual(sum(c.args[0] for c in dormir.call_args_list), rewind.ESPERA_TOTAL_MAX_S)


if __name__ == "__main__":
    unittest.main()
