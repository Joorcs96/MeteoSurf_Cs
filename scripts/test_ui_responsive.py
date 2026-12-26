"""Pruebas de verificación de interfaz responsiva en móvil (390 px) y escritorio (1366 px).

Comprueba que:
1. La aplicación web carga en servidor HTTP local sin excepciones.
2. En pantalla móvil (390x844) y escritorio (1366x768):
   - Las fotografías libres de los spots se renderizan con su contenedor de relación 16:9.
   - Los créditos de autoría y enlace de licencia se muestran sin romper el layout.
   - El comparador de condiciones históricas similares se inserta adecuadamente.
   - El formulario de registro de evidencia de sesión ("He surfeado hoy") está presente.
   - No existen elementos con desbordamiento horizontal fijo.
"""

import http.server
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import unittest


class SilentHTTPHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass  # Silenciar logs para no saturar salida de pruebas


class TestUIResponsive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
        
        # Iniciar servidor HTTP en hilo demonio
        # Con hilos: el navegador abre varias conexiones a la vez y un servidor de
        # una sola se quedaba esperando a una vacía, con la página en el esqueleto.
        # Puerto 0 = uno libre, para no chocar con otro servidor.
        cls.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), lambda *args, **kwargs: SilentHTTPHandler(*args, directory=cls.root_dir, **kwargs))
        cls.port = cls.httpd.server_address[1]
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.5)

        # Edge en el portátil de Jordi; Chrome en GitHub Actions.
        candidatos = [
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
            shutil.which("google-chrome"),
            shutil.which("chromium"),
        ]
        cls.navegador = next((c for c in candidatos if c and os.path.exists(c)), None)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.httpd.shutdown()
            cls.httpd.server_close()
        except Exception:
            pass

    def _render_page_dom(self, url, width, height):
        # `--dump-dom` cuenta tiempo virtual: con el equipo cargado vuelca la página
        # antes de que lleguen los módulos y sólo se ve el esqueleto inicial. En ese
        # caso se repite; si la web no arranca de verdad, fallan los tres intentos.
        for _ in range(3):
            html = self._volcar_dom(url, width, height)
            if not re.search(r'<main id="view">\s*<div class="skeleton"', html):
                break
        return html

    def _volcar_dom(self, url, width, height):
        if not self.navegador:
            self.skipTest("No hay Edge ni Chrome para las pruebas headless de renderizado")
            
        temp_profile = tempfile.mkdtemp()
        try:
            cmd = [
                self.navegador,
                "--headless=new",
                f"--user-data-dir={temp_profile}",
                f"--window-size={width},{height}",
                "--virtual-time-budget=4500",
                "--run-all-compositor-stages-before-draw",
                "--dump-dom",
                url
            ]
            res = subprocess.run(cmd, capture_output=True, text=True, timeout=45, encoding="utf-8", errors="replace")
            self.assertEqual(res.returncode, 0, f"El navegador falló con código {res.returncode}: {res.stderr}")
            return res.stdout
        finally:
            shutil.rmtree(temp_profile, ignore_errors=True)

    def test_mobile_390_planetario_render(self):
        url = f"http://127.0.0.1:{self.port}/index.html#/spot/Planetario"
        html = self._render_page_dom(url, 390, 844)
        
        # 1. Comprobar fotografía libre del spot y atribución
        # En v3 la foto va en el héroe de la ficha y la galería (con autor y licencia en el visor) en la pestaña Fotos.
        self.assertIn("v3-spot-hero", html, "Debe existir el héroe de la ficha con la foto del spot")
        self.assertIn("background-image:url(", html, "El héroe debe mostrar la foto libre del spot")
        self.assertIn('id="galeria"', html, "Debe existir la galería de fotos")
        self.assertIn('data-tab="fotos"', html, "Debe existir la pestaña Fotos")
        
        # 2. Comprobar comparador de condiciones históricas
        self.assertTrue(
            "Días históricos similares a la previsión actual" in html or "Comparador de condiciones históricas" in html,
            "Debe incluir el título del comparador de condiciones históricas"
        )
        
        # 3. Comprobar tarjeta de registro de evidencia de sesión
        self.assertIn("session-evidence-card", html, "Debe renderizar la tarjeta de evidencia de sesión")
        self.assertIn("btn-surfeado-hoy", html, "Debe incluir el botón 'He surfeado hoy'")
        self.assertIn("btn-mar-plano", html, "Debe incluir el botón 'Mar plano / Inviable'")

        # 4. Comprobar la vigía de ola y el enlace para guardar el clip grabado
        self.assertIn("vigia-ola", html, "Debe existir el botón de vigía de ola")
        self.assertIn("save-ola", html, "Debe existir el enlace para guardar el clip de la ola")
        self.assertIn("vigia-note", html, "Debe existir la nota que explica la vigía")
        # La cámara del club es la primera de Planetario y, si su emisión está
        # resuelta, es la que se puede grabar. Si no lo está, la nota lo dice.
        self.assertTrue(
            "surfers_castellon_hls" in html or "Surfers Castellón" in html or "emisión" in html,
            "Debe nombrar la cámara del club o explicar por qué no se puede reproducir",
        )

    def test_desktop_1366_planetario_render(self):
        url = f"http://127.0.0.1:{self.port}/index.html#/spot/Planetario"
        html = self._render_page_dom(url, 1366, 768)
        
        # Verificar presencia de layout de escritorio
        self.assertIn("v3-spot-hero", html)
        self.assertIn("background-image:url(", html)
        self.assertIn('id="galeria"', html)
        self.assertIn("similar-conditions-card", html)
        self.assertIn("session-evidence-card", html)
        self.assertIn("spot-layout", html)
        self.assertIn("vigia-ola", html)

    def test_mobile_390_vinaros_render(self):
        url = f"http://127.0.0.1:{self.port}/index.html#/spot/Vinaros"
        html = self._render_page_dom(url, 390, 844)
        
        # Verificar que otro spot distinto (Vinaròs) carga su foto propia
        self.assertIn("v3-spot-hero", html)
        self.assertIn("background-image:url(", html)
        self.assertIn('data-tab="fotos"', html)

    def test_css_reglas_responsivas_sin_overflow(self):
        css_path = os.path.join(self.root_dir, "css", "app.css")
        with open(css_path, "r", encoding="utf-8") as f:
            css = f.read()

        # Verificar que las nuevas clases usan anchos porcentuales o relativos y flex wrap
        self.assertIn(".spot-photo-container { position: relative; width: 100%; aspect-ratio: 16 / 9;", css)
        self.assertIn(".spot-photo-img { width: 100%; height: 100%; object-fit: cover;", css)
        self.assertIn("flex-wrap: wrap", css)
        # La vigía de ola y el distintivo de evidencia de surf necesitan estilos
        # propios; sin ellos el texto se sale en móvil.
        self.assertIn(".vigia-note", css)
        self.assertIn(".badge-ola", css)
        self.assertIn('#vigia-ola[aria-pressed="true"]', css)
        # Comprobar que no hay anchos fijos en px superiores a 360px en las nuevas clases
        for match in re.finditer(r"\.(?:spot-photo|similar|evidence)[^{]*\{([^}]+)\}", css):
            block = match.group(1)
            px_widths = re.findall(r"width:\s*(\d+)px", block)
            for w in px_widths:
                self.assertLessEqual(int(w), 360, f"Ancho fijo {w}px excede ancho mínimo móvil")


if __name__ == "__main__":
    unittest.main()
