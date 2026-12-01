from .ayudas import ADMIN, CLAVE, DOCENTE, ESTUDIANTE, GESTOR, GESTOR_2, ApiBase


class AutenticacionTest(ApiBase):
    def test_salud_publica(self):
        self.assertEqual(self.cliente.get("/api/salud").json, {"estado": "ok"})

    def test_login_devuelve_token_roles_y_permisos(self):
        r = self.cliente.post("/api/auth/login", json={"correo": ESTUDIANTE, "password": CLAVE})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["usuario"]["roles"], ["ESTUDIANTE"])
        self.assertIn("SOLICITAR_PRESTAMO", r.json["usuario"]["permisos"])
        self.assertNotIn("CONFIGURAR_POLITICAS", r.json["usuario"]["permisos"])
        self.assertNotIn("password", str(r.json).lower())

        admin = self.cliente.post(
            "/api/auth/login", json={"correo": ADMIN, "password": CLAVE}).json["usuario"]
        self.assertEqual(admin["roles"], ["ADMINISTRADOR_SISTEMA"])
        self.assertIn("GESTIONAR_USUARIOS_Y_ROLES", admin["permisos"])

    def test_login_no_distingue_correo_inexistente_de_clave_incorrecta(self):
        a = self.cliente.post("/api/auth/login", json={"correo": ESTUDIANTE, "password": "mala"})
        b = self.cliente.post("/api/auth/login", json={"correo": "nadie@x.edu", "password": "mala"})
        self.assertEqual((a.status_code, b.status_code), (401, 401))
        self.assertEqual(a.json, b.json)

    def test_login_se_bloquea_tras_intentos_fallidos(self):
        for _ in range(5):
            self.cliente.post("/api/auth/login", json={"correo": ESTUDIANTE, "password": "mala"})
        r = self.cliente.post("/api/auth/login", json={"correo": ESTUDIANTE, "password": CLAVE})
        self.assertEqual(r.status_code, 429)

    def test_login_con_cuerpo_invalido(self):
        self.assertEqual(self.cliente.post("/api/auth/login", data="x").status_code, 400)
        self.assertEqual(self.cliente.post(
            "/api/auth/login", json={"correo": 1, "password": 2}).status_code, 401)
        self.assertEqual(self.cliente.post(
            "/api/auth/login", json={"correo": ESTUDIANTE, "password": CLAVE,
                                     "recordarme": True}).status_code, 400)

    def test_yo_requiere_token_valido(self):
        self.assertEqual(self.cliente.get("/api/auth/yo").status_code, 401)
        r = self.cliente.get("/api/auth/yo", headers={"Authorization": "Bearer basura"})
        self.assertEqual(r.status_code, 401)
        self.assertEqual(self.cliente.get("/api/auth/yo", headers=self.ingresar()).json["correo"], ADMIN)

    def test_cambiar_password(self):
        h = self.ingresar(ESTUDIANTE)
        mala = self.cliente.post("/api/auth/cambiar-password", headers=h,
                                 json={"password_actual": "x", "password_nueva": "nueva-clave-1"})
        self.assertEqual(mala.status_code, 401)
        corta = self.cliente.post("/api/auth/cambiar-password", headers=h,
                                  json={"password_actual": CLAVE, "password_nueva": "corta"})
        self.assertEqual(corta.status_code, 400)
        ok = self.cliente.post("/api/auth/cambiar-password", headers=h,
                               json={"password_actual": CLAVE, "password_nueva": "nueva-clave-1"})
        self.assertEqual(ok.status_code, 200)
        self.assertEqual(self.cliente.get("/api/auth/yo", headers=h).status_code, 401)
        self.ingresar(ESTUDIANTE, "nueva-clave-1")

    def test_reinicio_de_password_por_gestor_revoca_la_sesion_anterior(self):
        admin = self.ingresar()
        anterior = self.ingresar(ESTUDIANTE)
        uid = self.usuario_id(ESTUDIANTE, admin)
        cambio = self.cliente.patch(
            f"/api/usuarios/{uid}", headers=admin, json={"password": "reiniciada-123"})
        self.assertEqual(cambio.status_code, 200, cambio.json)
        self.assertEqual(self.cliente.get("/api/auth/yo", headers=anterior).status_code, 401)
        self.ingresar(ESTUDIANTE, "reiniciada-123")

    def test_usuario_desactivado_pierde_acceso_aunque_tenga_token(self):
        admin = self.ingresar()
        h = self.ingresar(ESTUDIANTE)
        uid = self.usuario_id(ESTUDIANTE, admin)
        self.assertEqual(self.cliente.patch(f"/api/usuarios/{uid}", headers=admin,
                                            json={"activo": False}).status_code, 200)
        self.assertEqual(self.cliente.get("/api/auth/yo", headers=h).status_code, 401)
        r = self.cliente.post("/api/auth/login", json={"correo": ESTUDIANTE, "password": CLAVE})
        self.assertEqual(r.status_code, 401)


class EspaciosDeTrabajoTest(ApiBase):
    """Separación por espacio de trabajo: contexto activo, cambio y límites de permiso."""

    def _login(self, correo=ADMIN, password=CLAVE, **extra):
        return self.cliente.post(
            "/api/auth/login", json={"correo": correo, "password": password, **extra})

    def test_login_expone_espacios_y_limita_permisos_al_activo(self):
        u = self._login(ESTUDIANTE).json["usuario"]
        self.assertEqual(u["espacios_disponibles"], ["PERSONAL"])
        self.assertEqual(u["espacio_activo"], "PERSONAL")
        self.assertIn("SOLICITAR_PRESTAMO", u["permisos"])
        self.assertNotIn("REGISTRAR_ENTREGA_PRESTAMO", u["permisos"])

    def test_administrador_usa_inventario_y_administracion_sin_rol_gestor(self):
        u = self._login(ADMIN).json["usuario"]
        self.assertEqual(u["roles"], ["ADMINISTRADOR_SISTEMA"])
        self.assertEqual(set(u["espacios_disponibles"]), {"INVENTARIO", "ADMINISTRACION"})
        self.assertEqual(u["espacio_activo"], "ADMINISTRACION")   # predeterminado del administrador
        self.assertIn("GESTIONAR_USUARIOS_Y_ROLES", u["permisos"])
        self.assertNotIn("REGISTRAR_ENTREGA_PRESTAMO", u["permisos"])

    def test_login_recuerda_el_espacio_valido_y_descarta_el_invalido(self):
        inventario = self._login(ADMIN, espacio="INVENTARIO").json["usuario"]
        self.assertEqual(inventario["espacio_activo"], "INVENTARIO")
        self.assertIn("REGISTRAR_ENTREGA_PRESTAMO", inventario["permisos"])
        self.assertNotIn("GESTIONAR_USUARIOS_Y_ROLES", inventario["permisos"])
        # un espacio inexistente o no disponible cae al predeterminado, sin error
        self.assertEqual(
            self._login(ADMIN, espacio="LUNA").json["usuario"]["espacio_activo"], "ADMINISTRACION")
        self.assertEqual(
            self._login(ESTUDIANTE, espacio="INVENTARIO").json["usuario"]["espacio_activo"], "PERSONAL")

    def test_el_estudiante_gestor_alterna_entre_personal_e_inventario(self):
        personal = self._login(GESTOR).json["usuario"]
        self.assertEqual(personal["espacio_activo"], "PERSONAL")   # prioriza el perfil prestatario
        self.assertEqual(set(personal["espacios_disponibles"]), {"PERSONAL", "INVENTARIO"})
        h = self.ingresar(GESTOR, espacio="PERSONAL")
        cambio = self.cliente.post("/api/auth/espacio", headers=h, json={"espacio": "INVENTARIO"})
        self.assertEqual(cambio.status_code, 200, cambio.json)
        self.assertEqual(cambio.json["usuario"]["espacio_activo"], "INVENTARIO")
        inventario = {"Authorization": f"Bearer {cambio.json['token']}"}
        self.assertEqual(
            self.cliente.get("/api/auth/yo", headers=inventario).json["espacio_activo"], "INVENTARIO")

    def test_cambiar_a_un_espacio_no_disponible_devuelve_403(self):
        gestor = self.ingresar(GESTOR, espacio="PERSONAL")
        negado = self.cliente.post(
            "/api/auth/espacio", headers=gestor, json={"espacio": "ADMINISTRACION"})
        self.assertEqual(negado.status_code, 403, negado.json)
        invalido = self.cliente.post(
            "/api/auth/espacio", headers=gestor, json={"espacio": "LUNA"})
        self.assertEqual(invalido.status_code, 400, invalido.json)

    def test_el_espacio_activo_restringe_las_operaciones_del_rol(self):
        libro = {"tipo": "LIBRO", "codigo": "LIB-ESP", "nombre": "Espacios de trabajo",
                 "categoria": "Pruebas", "atributos": {"isbn": "9", "autor": "Autoría"}}
        personal = self.ingresar(GESTOR, espacio="PERSONAL")
        # en Personal no puede operar inventario aunque su rol de gestor lo permita
        self.assertEqual(
            self.cliente.post("/api/items", headers=personal, json=libro).status_code, 403)
        inventario = self.ingresar(GESTOR, espacio="INVENTARIO")
        self.assertEqual(
            self.cliente.post("/api/items", headers=inventario, json=libro).status_code, 201)

    def test_token_heredado_sin_espacio_recibe_contexto_seguro(self):
        anterior = self.ingresar(ESTUDIANTE)["Authorization"].split()[1]
        with self.app.app_context():
            servicios = self.app.extensions["servicios"]
            uid, version, _ = servicios.tokens.verificar(anterior)
            usuario = servicios.identidad.usuario_de_sesion(uid, version)
            usuario.espacioActivo = None                 # token anterior, sin el nuevo campo
            heredado = servicios.tokens.emitir(usuario)
        yo = self.cliente.get("/api/auth/yo", headers={"Authorization": f"Bearer {heredado}"})
        self.assertEqual(yo.status_code, 200, yo.json)
        self.assertEqual(yo.json["espacio_activo"], "PERSONAL")
        self.assertIn("SOLICITAR_PRESTAMO", yo.json["permisos"])


class GestionUsuariosTest(ApiBase):
    NUEVO = {
        "nombre": "Ana Quispe", "correo": "Ana.Quispe@escuela.edu", "password": "clave-segura-1",
        "perfiles": {"ESTUDIANTE": {"codigo_estudiante": "EST-2026-050"}},
    }

    def test_solo_el_administrador_gestiona_usuarios(self):
        h = self.ingresar(ESTUDIANTE)
        self.assertEqual(self.cliente.get("/api/usuarios", headers=h).status_code, 403)
        self.assertEqual(self.cliente.post("/api/usuarios", headers=h, json=self.NUEVO).status_code, 403)
        self.assertEqual(self.cliente.get("/api/usuarios").status_code, 401)
        gestor = self.ingresar(GESTOR)
        self.assertEqual(self.cliente.get("/api/usuarios", headers=gestor).status_code, 403)
        prestatarios = self.cliente.get("/api/usuarios/prestatarios", headers=gestor)
        self.assertEqual(prestatarios.status_code, 200)
        self.assertEqual(set(prestatarios.json[0]), {"id", "nombre", "correo", "roles"})
        # La búsqueda por defecto se corta en 50: el padrón completo se lista con todos=true.
        todos = self.cliente.get("/api/usuarios/prestatarios?todos=true", headers=gestor).json
        roles = {u["correo"]: u["roles"] for u in todos}
        self.assertEqual((roles[ESTUDIANTE], roles[DOCENTE]), (["ESTUDIANTE"], ["DOCENTE"]))
        self.assertNotIn(ADMIN, [u["correo"] for u in prestatarios.json])
        # Espacio de administración: solo el listado completo del historial.
        administracion = self.ingresar(ADMIN, espacio="ADMINISTRACION")
        self.assertEqual(self.cliente.get(
            "/api/usuarios/prestatarios", headers=administracion).status_code, 403)
        historial = self.cliente.get(
            "/api/usuarios/prestatarios?todos=true", headers=administracion)
        self.assertEqual(historial.status_code, 200)
        self.assertIn(ESTUDIANTE, [u["correo"] for u in historial.json])
        self.assertNotIn(ADMIN, [u["correo"] for u in historial.json])
        self.assertEqual(self.cliente.get(
            "/api/usuarios/prestatarios?todos=true", headers=h).status_code, 403)
        filtrados = self.cliente.get(
            "/api/usuarios/prestatarios?q=villasante", headers=gestor).json
        self.assertEqual([u["nombre"] for u in filtrados], ["Jesus Gustavo Perez Villasante"])
        docentes = self.cliente.get("/api/usuarios/prestatarios?rol=DOCENTE", headers=gestor).json
        self.assertIn(DOCENTE, [u["correo"] for u in docentes])
        self.assertTrue(all("DOCENTE" in u["roles"] for u in docentes))
        self.assertEqual(self.cliente.get(
            "/api/usuarios/prestatarios?rol=GESTOR", headers=gestor).status_code, 400)

    def test_registrar_usuario_usa_politicas_por_rol_y_modalidad(self):
        h = self.ingresar()
        r = self.cliente.post("/api/usuarios", headers=h, json=self.NUEVO)
        self.assertEqual(r.status_code, 201, r.json)
        self.assertEqual(r.json["correo"], "ana.quispe@escuela.edu")
        self.assertEqual(r.json["roles"], ["ESTUDIANTE"])
        self.assertTrue(r.json["habilitado"])
        self.assertNotIn("politica_servicio_id", r.json["perfiles"]["ESTUDIANTE"])
        politicas = self.cliente.get("/api/politicas", headers=h).json
        estudiante = [p for p in politicas if p["rol"] == "ESTUDIANTE"]
        self.assertEqual([(p["modalidad"], p["dias_prestamo"]) for p in estudiante],
                         [("In situ (en sala)", 1), ("Externa (a domicilio)", 7)])
        self.ingresar("ana.quispe@escuela.edu", "clave-segura-1")
        self.assertNotIn("password", str(r.json).lower())

    def test_usuario_con_varios_roles(self):
        h = self.ingresar()
        datos = dict(self.NUEVO, correo="multi@escuela.edu", perfiles={
            "DOCENTE": {"codigo_empleado": "DOC-9", "tipo_contrato": "Parcial"},
            "GESTOR_INVENTARIO": {"codigo_empleado": "DOC-9", "area_responsable": "Biblioteca"}})
        r = self.cliente.post("/api/usuarios", headers=h, json=datos)
        self.assertEqual(r.status_code, 201, r.json)
        self.assertEqual(sorted(r.json["roles"]), ["DOCENTE", "GESTOR_INVENTARIO"])
        self.assertIsNotNone(r.json["perfiles"]["GESTOR_INVENTARIO"]["fecha_asignacion"])

    def test_validaciones_de_registro(self):
        h = self.ingresar()
        casos = {
            "sin perfiles": dict(self.NUEVO, perfiles={}),
            "rol desconocido": dict(self.NUEVO, perfiles={"ALUMNO": {}}),
            "perfil incompleto": dict(self.NUEVO, perfiles={"ESTUDIANTE": {}}),
            "correo inválido": dict(self.NUEVO, correo="no-es-correo"),
            "clave corta": dict(self.NUEVO, password="abc"),
            "sin nombre": dict(self.NUEVO, nombre="  "),
        }
        for nombre, cuerpo in casos.items():
            r = self.cliente.post("/api/usuarios", headers=h, json=cuerpo)
            self.assertEqual(r.status_code, 400, nombre)

    def test_rechaza_campos_desconocidos_en_usuario_y_perfil(self):
        h = self.ingresar()
        self.assertEqual(self.cliente.post(
            "/api/usuarios", headers=h, json=dict(self.NUEVO, apodo="Ana")).status_code, 400)
        invalido = dict(self.NUEVO, correo="perfil-invalido@escuela.edu", perfiles={
            "ESTUDIANTE": {"codigo_estudiante": "EST-404", "carrera": "CC"}})
        self.assertEqual(self.cliente.post(
            "/api/usuarios", headers=h, json=invalido).status_code, 400)

    def test_limita_parametros_de_busqueda_e_identificadores(self):
        h = self.ingresar()
        self.assertEqual(self.cliente.get(
            f"/api/usuarios?q={'x' * 121}", headers=h).status_code, 400)
        self.assertEqual(self.cliente.get(
            "/api/usuarios?orden=nombre", headers=h).status_code, 400)
        self.assertEqual(self.cliente.get(
            "/api/usuarios/999999999999999999999999", headers=h).status_code, 400)

    def test_correo_y_codigo_duplicados(self):
        h = self.ingresar()
        self.assertEqual(self.cliente.post("/api/usuarios", headers=h, json=self.NUEVO).status_code, 201)
        r = self.cliente.post("/api/usuarios", headers=h, json=self.NUEVO)
        self.assertEqual(r.status_code, 409)
        otro = dict(self.NUEVO, correo="otra@escuela.edu")  # mismo código de estudiante
        self.assertEqual(self.cliente.post("/api/usuarios", headers=h, json=otro).status_code, 409)

    def test_usuario_sin_password_no_puede_ingresar_hasta_que_se_asigne(self):
        h = self.ingresar()
        datos = {k: v for k, v in self.NUEVO.items() if k != "password"}
        uid = self.cliente.post("/api/usuarios", headers=h, json=datos).json["id"]
        r = self.cliente.post("/api/auth/login", json={"correo": datos["correo"], "password": "x" * 10})
        self.assertEqual(r.status_code, 401)
        self.cliente.patch(f"/api/usuarios/{uid}", headers=h, json={"password": "asignada-123"})
        self.ingresar(datos["correo"].lower(), "asignada-123")

    def test_actualizar_matricula_deshabilita_al_estudiante(self):
        h = self.ingresar()
        uid = self.usuario_id(ESTUDIANTE, h)
        r = self.cliente.patch(f"/api/usuarios/{uid}", headers=h,
                               json={"perfiles": {"ESTUDIANTE": {"matricula_vigente": False}}})
        self.assertEqual(r.status_code, 200, r.json)
        self.assertFalse(r.json["habilitado"])
        self.assertEqual(r.json["perfiles"]["ESTUDIANTE"]["codigo_estudiante"], "20230447")
        habilitados = self.cliente.get("/api/usuarios?habilitado=true", headers=h).json
        self.assertNotIn(ESTUDIANTE, [u["correo"] for u in habilitados])

    def test_vinculacion_del_personal_controla_su_habilitacion(self):
        h = self.ingresar()
        datos = dict(self.NUEVO, correo="docente@escuela.edu", perfiles={
            "DOCENTE": {"codigo_empleado": "DOC-88", "tipo_contrato": "Contratado",
                        "vinculacion_vigente": False}})
        creado = self.cliente.post("/api/usuarios", headers=h, json=datos)
        self.assertEqual(creado.status_code, 201, creado.json)
        self.assertFalse(creado.json["habilitado"])
        self.assertFalse(creado.json["perfiles"]["DOCENTE"]["vinculacion_vigente"])
        self.assertIn("vinculación", creado.json["motivo_no_habilitado"])

        actualizado = self.cliente.patch(
            f"/api/usuarios/{creado.json['id']}", headers=h,
            json={"perfiles": {"DOCENTE": {"vinculacion_vigente": True}}})
        self.assertEqual(actualizado.status_code, 200, actualizado.json)
        self.assertTrue(actualizado.json["habilitado"])
        self.assertTrue(actualizado.json["perfiles"]["DOCENTE"]["vinculacion_vigente"])

    def test_un_segundo_perfil_vigente_mantiene_habilitado_al_usuario(self):
        h = self.ingresar()
        datos = dict(self.NUEVO, correo="doble@escuela.edu", perfiles={
            "DOCENTE": {"codigo_empleado": "DOC-89", "tipo_contrato": "Contratado",
                        "vinculacion_vigente": False},
            "ADMINISTRATIVO": {"codigo_empleado": "ADM-89", "cargo_administrativo": "Apoyo",
                               "vinculacion_vigente": True}})
        creado = self.cliente.post("/api/usuarios", headers=h, json=datos)
        self.assertEqual(creado.status_code, 201, creado.json)
        self.assertTrue(creado.json["habilitado"])

    def test_agregar_y_quitar_perfil(self):
        h = self.ingresar()
        uid = self.usuario_id(ESTUDIANTE, h)
        r = self.cliente.patch(f"/api/usuarios/{uid}", headers=h, json={"perfiles": {
            "DOCENTE": {"codigo_empleado": "DOC-77", "tipo_contrato": "Contratado"}}})
        self.assertEqual(sorted(r.json["roles"]), ["DOCENTE", "ESTUDIANTE"])
        r = self.cliente.patch(f"/api/usuarios/{uid}", headers=h, json={"perfiles": {"ESTUDIANTE": None}})
        self.assertEqual(r.json["roles"], ["DOCENTE"])
        r = self.cliente.patch(f"/api/usuarios/{uid}", headers=h, json={"perfiles": {"DOCENTE": None}})
        self.assertEqual(r.status_code, 400)

    def test_filtros_de_listado(self):
        h = self.ingresar()
        gestores = self.cliente.get("/api/usuarios?rol=GESTOR_INVENTARIO", headers=h).json
        self.assertEqual({u["correo"] for u in gestores}, {GESTOR, GESTOR_2})
        administradores = self.cliente.get(
            "/api/usuarios?rol=ADMINISTRADOR_SISTEMA", headers=h).json
        self.assertEqual({u["correo"] for u in administradores}, {ADMIN})
        self.assertEqual([u["correo"] for u in
                          self.cliente.get("/api/usuarios?q=villasante", headers=h).json], [ESTUDIANTE])
        self.assertEqual(self.cliente.get("/api/usuarios?rol=XX", headers=h).status_code, 400)
        self.assertEqual(self.cliente.get("/api/usuarios?activo=quizas", headers=h).status_code, 400)

    def test_no_puede_autodesactivarse_ni_quitarse_la_administracion(self):
        h = self.ingresar()
        yo = self.usuario_id(ADMIN, h)
        self.assertEqual(self.cliente.patch(f"/api/usuarios/{yo}", headers=h,
                                            json={"activo": False}).status_code, 409)
        self.assertEqual(self.cliente.patch(f"/api/usuarios/{yo}", headers=h, json={
            "perfiles": {"ADMINISTRADOR_SISTEMA": None}}).status_code, 409)

    def test_siempre_queda_un_administrador_activo(self):
        h = self.ingresar()
        admin = self.usuario_id(ADMIN, h)
        otro = self.cliente.post("/api/usuarios", headers=h, json=dict(
            self.NUEVO, correo="a2@escuela.edu", perfiles={"ADMINISTRADOR_SISTEMA": {
                "codigo_empleado": "A-2"}})).json["id"]
        h2 = self.ingresar("a2@escuela.edu", "clave-segura-1")
        # El segundo administrador puede desactivar al primero.
        self.assertEqual(self.cliente.patch(f"/api/usuarios/{admin}", headers=h2,
                                            json={"activo": False}).status_code, 200)
        # Ahora es el único administrador activo y no puede quitarse el perfil.
        self.assertEqual(self.cliente.patch(f"/api/usuarios/{otro}", headers=h2,
                                            json={"perfiles": {"ADMINISTRADOR_SISTEMA": None,
                                                               "DOCENTE": {"codigo_empleado": "X",
                                                                           "tipo_contrato": "Y"}}}
                                            ).status_code, 409)

    def test_usuario_inexistente(self):
        h = self.ingresar()
        self.assertEqual(self.cliente.get("/api/usuarios/9999", headers=h).status_code, 404)
        self.assertEqual(self.cliente.patch("/api/usuarios/9999", headers=h, json={}).status_code, 404)

    def test_politicas_por_perfil(self):
        politicas = self.cliente.get("/api/politicas", headers=self.ingresar(ESTUDIANTE)).json
        por_rol = {p["rol"]: p for p in politicas}
        self.assertEqual(set(por_rol), {"ESTUDIANTE", "DOCENTE", "ADMINISTRATIVO"})
        self.assertLess(por_rol["ESTUDIANTE"]["max_items_simultaneos"],
                        por_rol["DOCENTE"]["max_items_simultaneos"])
        self.assertNotIn("MOBILIARIO", por_rol["ESTUDIANTE"]["tipos_recurso_permitidos"])
        self.assertEqual(self.cliente.get("/api/politicas").status_code, 401)
