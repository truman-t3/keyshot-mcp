import os
import sys
import tempfile
import types
import unittest
from unittest.mock import Mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import keyshot_bridge as bridge  # noqa: E402
from test_bridge import PNG  # noqa: E402


class FakeNode:
    def __init__(self, node_id, name, material="Default", path=None):
        self._id = node_id
        self._name = name
        self._material = material
        self._path = path or f"/{name}[1]"
        self.visible = True

    def getID(self):
        return self._id

    def getName(self):
        return self._name

    def getPath(self):
        return self._path

    def getKind(self):
        return "Part"

    def getMaterial(self):
        return self._material

    def getChildren(self):
        return []

    def show(self):
        self.visible = True
        return True

    def hide(self):
        self.visible = False
        return True


class FakeMaterial:
    def __init__(self, name):
        self.name = name
        self.params = {"roughness": 0.2, "diffuse": (0.5, 0.5, 0.5)}
        self.nodes = [{"id": "root", "type": "Plastic"}]
        self.connections = [("shader", None, "root", "surface")]
        self._counter = 0

    def getType(self):
        return "Plastic"

    def getParameters(self):
        return dict(self.params)

    def setParameter(self, key, value):
        self.params[key] = value
        return True

    def setName(self, new_name):
        self.name = new_name
        return True

    def getNodes(self):
        return list(self.nodes)

    def getConnections(self):
        return list(self.connections)

    def addNode(self, node_type):
        self._counter += 1
        nid = f"node_{self._counter}"
        self.nodes.append({"id": nid, "type": node_type})
        return nid

    def setNodeParameter(self, node_id, key, value):
        for n in self.nodes:
            if n["id"] == node_id:
                n[key] = value
                return True
        return False

    def connect(self, src, src_out_or_dst, dst_or_input, dst_input=None):
        if dst_input is None:
            self.connections.append((src, None, src_out_or_dst, dst_or_input))
        else:
            self.connections.append((src, src_out_or_dst, dst_or_input, dst_input))
        return True

    def disconnect(self, target, target_input):
        self.connections = [c for c in self.connections if not (c[2] == target and c[3] == target_input)]
        return True

    def removeNode(self, node_id):
        self.nodes = [n for n in self.nodes if n["id"] != node_id]
        return True


class FakeEnvironment:
    def __init__(self):
        self.name = "Studio"
        self.brightness = 1.0
        self.rotation = 0.0
        self.bg_color = (0.1, 0.1, 0.1)

    def getName(self):
        return self.name

    def getBrightness(self):
        return self.brightness

    def setBrightness(self, val):
        self.brightness = val

    def getRotation(self):
        return self.rotation

    def setRotation(self, val):
        self.rotation = val

    def getBackgroundColor(self):
        return self.bg_color

    def setBackgroundColor(self, rgb):
        self.bg_color = rgb


class V11NonGuiFeaturesTest(unittest.TestCase):
    def setUp(self):
        self._orig_lux = bridge.lux
        self.tmp = tempfile.TemporaryDirectory()
        self.out_dir = os.path.join(self.tmp.name, "out")
        os.makedirs(self.out_dir, exist_ok=True)
        self.scene_path = os.path.join(self.tmp.name, "base.bip")
        with open(self.scene_path, "w", encoding="utf-8") as f:
            f.write("bip")

        self.cap = FakeNode(1, "Cap", "Mat_A", "/Cap[1]")
        self.body = FakeNode(2, "Body", "Mat_B", "/Body[1]")
        self.materials = {
            "Mat_A": FakeMaterial("Mat_A"),
            "Mat_B": FakeMaterial("Mat_B"),
        }
        self.env = FakeEnvironment()
        self.saved_scenes = []
        self.opened_scenes = []
        self.rendered_files = []
        self.active_cam = "Hero"
        self.cam_pos = (0.0, 0.0, 10.0)
        self.cam_look = (0.0, 0.0, 0.0)

        fake = types.SimpleNamespace()
        fake.CAMERA_TYPE_PERSPECTIVE = 1
        fake.BACKGROUND_COLOR = 2
        fake.getObjects = lambda: [self.cap, self.body]
        fake.getCameras = lambda: ["Hero", "Side", "last_active"]
        fake.setCamera = lambda name: setattr(self, "active_cam", name) or True
        fake.getEnvironments = lambda: ["Studio", "Outdoor"]
        fake.getActiveEnvironment = lambda: self.env
        fake.setActiveEnvironment = lambda name: setattr(self.env, "name", name)
        fake.setBackgroundType = lambda mode: True
        fake.getSceneMaterials = lambda: list(self.materials.keys())
        fake.getLibraryMaterials = lambda: ["Brushed Aluminum", "Matte Black ABS", "Clear Glass"]
        fake.getMaterial = lambda name: self.materials.get(name)
        fake.setObjectMaterial = self._set_obj_mat
        fake.renameMaterial = self._rename_mat
        fake.sync = lambda: None
        fake.openScene = lambda p: self.opened_scenes.append(p)
        fake.saveScene = self._save_scene
        fake.renderImage = self._render_image
        self.alpha = []
        fake.getRenderOptions = lambda: types.SimpleNamespace(setOutputAlphaChannel=self.alpha.append)
        fake.getSceneTree = lambda: types.SimpleNamespace(
            getBoundingBox=lambda world=True: ((-1.0, -1.0, -1.0), (1.0, 1.0, 1.0))
        )
        fake.getCameraPosition = lambda: self.cam_pos
        fake.getCameraLookAt = lambda: self.cam_look
        fake.getCameraUp = lambda: (0.0, 1.0, 0.0)
        fake.getCameraFieldOfView = lambda: 45.0
        fake.getCameraLens = lambda: {"lens": 1}
        fake.setCameraLookAt = lambda pt: setattr(self, "cam_look", pt) or True
        fake.setCameraPosition = lambda pos: setattr(self, "cam_pos", pos) or True
        fake.saveCamera = lambda *args: True

        bridge.lux = fake

    def tearDown(self):
        bridge.lux = self._orig_lux
        self.tmp.cleanup()

    def _set_obj_mat(self, mat, obj):
        for node in (self.cap, self.body):
            if node.getID() == obj or node is obj:
                node._material = mat
                return True
        return False

    def _rename_mat(self, old, new):
        if old not in self.materials:
            return False
        mat = self.materials.pop(old)
        mat.setName(new)
        self.materials[new] = mat
        return True

    def _save_scene(self, path):
        with open(path, "w", encoding="utf-8") as f:
            f.write("saved")
        self.saved_scenes.append(path)

    def _render_image(self, path, width=1920, height=1080, opts=None):
        with open(path, "wb") as f:
            f.write(PNG)
        self.rendered_files.append(path)

    def _defaults(self):
        return {"outputDir": self.out_dir, "allowExternalOutputs": False}

    def test_srgb_hex_to_linear_rgb_conversion(self):
        self.assertEqual(bridge.parse_color_value("#000000"), (0.0, 0.0, 0.0))
        self.assertEqual(bridge.parse_color_value("#FFFFFF"), (1.0, 1.0, 1.0))
        r, g, b = bridge.parse_color_value("#808080")
        self.assertAlmostEqual(r, 0.215861, places=4)
        self.assertEqual((r, g, b), (r, r, r))

    def test_set_visibility_batch_and_single(self):
        out_bip = os.path.join(self.out_dir, "vis.bip")
        outputs, warnings = [], []
        data = bridge.set_visibility(
            {
                "scenePath": self.scene_path,
                "targets": [
                    {"objectName": "Cap", "visible": False},
                    {"objectPath": "/Body[1]", "visible": True},
                ],
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(data["count"], 2)
        self.assertFalse(self.cap.visible)
        self.assertTrue(self.body.visible)
        self.assertEqual(outputs, [out_bip])

    def test_list_materials_with_query_and_limit(self):
        data = bridge.list_materials(
            {"scenePath": self.scene_path, "scope": "all", "query": "alumin", "limit": 5}
        )
        self.assertEqual(data["sceneMaterials"], [])
        self.assertEqual(data["libraryMaterials"], ["Brushed Aluminum"])
        self.assertEqual(data["libraryCount"], 1)

    def test_get_and_set_material_parameters_with_hex(self):
        info = bridge.get_material({"scenePath": self.scene_path, "objectName": "Cap"})
        self.assertEqual(info["materialName"], "Mat_A")
        self.assertEqual(info["type"], "Plastic")

        out_bip = os.path.join(self.out_dir, "cmf.bip")
        outputs, warnings = [], []
        updated = bridge.set_material_parameters(
            {
                "scenePath": self.scene_path,
                "materialName": "Mat_A",
                "parameters": {"diffuse": "#FF0000", "roughness": 0.35},
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(updated["appliedParameters"]["diffuse"], [1.0, 0.0, 0.0])
        self.assertEqual(updated["appliedParameters"]["roughness"], 0.35)
        self.assertEqual(self.materials["Mat_A"].params["roughness"], 0.35)

    def test_linked_material_requires_confirmation_for_all_mutations(self):
        self.body._material = "Mat_A"
        target = {"objectPath": self.cap.getPath(), "outputScenePath": os.path.join(self.out_dir, "edit.bip")}
        warnings = []
        usage = bridge.get_material(target, warnings)["usage"]
        self.assertTrue(warnings)
        self.assertTrue(usage["shared"])
        self.assertEqual([o["objectPath"] for o in usage["objects"]], ["/Cap[1]", "/Body[1]"])
        edit = {**target, "parameters": {"roughness": 0.6}}
        for fn, data in [
            (bridge.set_material_parameters, edit),
            (bridge.edit_material_graph, {**target, "operations": [{"action": "remove_node", "nodeId": "root"}]}),
            (bridge.rename_material, {"materialName": "Mat_A", "newName": "Blue"}),
        ]:
            with self.subTest(method=fn.__name__), self.assertRaises(bridge.SharedMaterialError) as blocked:
                fn(data, [], [])
            self.assertEqual(blocked.exception.details["usage"], usage)
        self.assertEqual(self.saved_scenes, [])
        self.assertEqual(self.materials["Mat_A"].params["roughness"], 0.2)
        data = bridge.set_material_parameters({**edit, "allowSharedMaterial": True}, [], [])
        self.assertEqual(data["usage"], usage)
        self.assertEqual(self.materials["Mat_A"].params["roughness"], 0.6)

    def test_variant_scope_consent_does_not_carry_over(self):
        self.body._material = "Mat_A"
        edit = {"objectName": "Cap", "parameters": {"roughness": 0.6}}
        payload = {"scenePath": self.scene_path, "outputDir": self.out_dir, "variants": [
            {"name": "All", "materialParameters": [{**edit, "allowSharedMaterial": True}]},
            {"name": "Blocked", "materialParameters": [edit]},
        ]}
        results = bridge.render_variants(payload, [], [])["results"]
        self.assertTrue(results[0]["ok"])
        self.assertFalse(results[1]["ok"])
        self.assertEqual(results[1]["usage"]["objectCount"], 2)
        self.assertEqual(os.listdir(self.out_dir), ["All.png"])

    def test_rename_material(self):
        out_bip = os.path.join(self.out_dir, "renamed.bip")
        outputs, warnings = [], []
        data = bridge.rename_material(
            {
                "scenePath": self.scene_path,
                "materialName": "Mat_A",
                "newName": "Anodized_Red",
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(data["newName"], "Anodized_Red")
        self.assertIn("Anodized_Red", self.materials)

    def test_edit_material_graph_with_aliases(self):
        out_bip = os.path.join(self.out_dir, "graph.bip")
        outputs, warnings = [], []
        data = bridge.edit_material_graph(
            {
                "scenePath": self.scene_path,
                "materialName": "Mat_A",
                "operations": [
                    {
                        "action": "add_node",
                        "nodeType": "NoiseTexture",
                        "nodeId": "tex1",
                        "parameters": {"color": "#FFFFFF", "scale": 2.5},
                    },
                    {
                        "action": "connect",
                        "sourceNode": "tex1",
                        "targetNode": "root",
                        "targetInput": "bump",
                    },
                    {
                        "action": "disconnect",
                        "targetNode": "root",
                        "targetInput": "bump",
                    },
                    {"action": "remove_node", "nodeId": "tex1"},
                ],
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(len(data["operations"]), 4)
        self.assertEqual(self.materials["Mat_A"].connections, [("shader", None, "root", "surface")])
        self.assertEqual(len(self.materials["Mat_A"].nodes), 1)

    def test_environment_rejects_unknown_false_and_silent_noop_before_save(self):
        dest = os.path.join(self.out_dir, "changed.bip")
        for name, result in [("Missing", True), ("Outdoor", False), ("Outdoor", True), ("Outdoor", None)]:
            with self.subTest(name=name, result=result):
                bridge.lux.setActiveEnvironment = Mock(return_value=result)
                with self.assertRaisesRegex(RuntimeError, "environment|Environment"):
                    bridge.set_environment({"environmentName": name, "outputScenePath": dest}, [], [])
                self.assertFalse(os.path.exists(dest))
        self.assertEqual(self.saved_scenes, [])
        self.assertEqual(self.env.getName(), "Studio")

    def test_environment_file_readback_and_silent_brightness_failure(self):
        path = os.path.join(self.out_dir, "lighting.hdr")
        with open(path, "wb"):
            pass
        self.env.setLightingEnvironment = Mock(return_value=True)
        self.env.getLightingEnvironment = lambda: path + ".other"
        with self.assertRaisesRegex(RuntimeError, "verify active environment file"):
            bridge.set_environment({"environmentPath": path}, [], [], persist=False)
        self.env.getLightingEnvironment = lambda: path
        bridge.set_environment({"environmentPath": path}, [], [], persist=False)
        self.env.setBrightness = lambda value: None
        with self.assertRaisesRegex(RuntimeError, "brightness"):
            bridge.set_environment({"brightness": 3.0}, [], [], persist=False)

    def test_invalid_environment_blocks_product_before_saving_or_rendering(self):
        result = bridge.product_render({
            "scenePath": self.scene_path, "environmentName": "Missing",
            "outputScenePath": os.path.join(self.out_dir, "copy.bip"),
            "outputPath": os.path.join(self.out_dir, "copy.png"),
        }, [], [])
        self.assertIn("Environment not found", result["operationError"])
        self.assertEqual(self.saved_scenes, [])
        self.assertEqual(self.rendered_files, [])

    def test_solid_and_transparent_render_options_are_per_view(self):
        self.env.setBackgroundColor = lambda rgb: None
        with self.assertRaisesRegex(RuntimeError, "background color"):
            bridge.set_environment({"backgroundColor": "#FF0000"}, [], [], persist=False)
        for i, fields in enumerate([{}, {"backgroundColor": "#FF0000"},
                                    {"backgroundColor": "#00FF00", "transparentBackground": True},
                                    {"transparentBackground": False}, {}]):
            bridge.render({"outputPath": os.path.join(self.out_dir, str(i) + ".png"), **fields}, [], [])
        self.assertEqual(self.alpha, [False, True, False])
        with self.assertRaisesRegex(RuntimeError, "JPEG"):
            bridge.render({"outputPath": os.path.join(self.out_dir, "a.jpg"), "transparentBackground": True}, [], [])
        bridge.lux.getRenderOptions = lambda: types.SimpleNamespace(
            setOutputAlphaChannel=lambda enabled: True, getDict=lambda: {"output_alpha_channel": True})
        with self.assertRaisesRegex(RuntimeError, "alpha channel"):
            bridge.build_render_options(None, None, False)

    def test_list_environments_and_background_color(self):
        env_info = bridge.list_environments()
        self.assertEqual(env_info["count"], 2)
        self.assertEqual(env_info["active"]["name"], "Studio")

        out_bip = os.path.join(self.out_dir, "bg.bip")
        outputs, warnings = [], []
        res = bridge.set_environment(
            {
                "scenePath": self.scene_path,
                "backgroundColor": "#FFFFFF",
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(res["backgroundColor"], [1.0, 1.0, 1.0])
        self.assertEqual(self.env.bg_color, (1.0, 1.0, 1.0))

    def test_byte_background_is_distinct_from_linear_shader_color(self):
        self.env.bg_color = (0, 0, 0)
        bridge.set_environment({"backgroundColor": "#80C0FF"}, [], [], persist=False)
        self.assertEqual(self.env.bg_color, (128, 192, 255))
        self.assertEqual(bridge.list_environments()["active"]["backgroundColor"],
                         list(bridge.parse_color_value("#80C0FF")))
        self.env.setBackgroundColor = lambda rgb: False
        with self.assertRaisesRegex(RuntimeError, "background color"):
            bridge.set_environment({"backgroundColor": "#FFFFFF"}, [], [], persist=False)

    def test_keyshot14_graph_root_owns_name_surface_owns_parameters(self):
        graph, root, shader, edge, color = (Mock() for _ in range(5))
        bridge.lux.getMaterialGraph = lambda name: graph
        graph.getRoot.return_value = root
        graph.getNodes.return_value = (root, shader)
        root.getID.return_value, shader.getID.return_value = 1, 2
        root.getInputEdge.return_value = edge
        edge.getSourceNode.return_value = shader
        root.getParameters.return_value = [types.SimpleNamespace(getName=lambda: "surface", isPure=lambda: True)]
        shader.getInputEdge.side_effect = RuntimeError("No input edge")
        shader.getParameters.return_value = [color]
        shader.getParameter.return_value = color
        color.getName.return_value = "diffuse"
        color.isPure.return_value = False
        color.getType.return_value = 14
        color.getValue.return_value = (0.1, 0.2, 0.3, 0.6)
        color.setValue.side_effect = lambda v: setattr(color.getValue, "return_value", v) or True
        target = {"materialName": "Mat_A"}
        info = bridge.get_material(target)
        self.assertEqual(info["surfaceNode"], "2")
        self.assertEqual(info["connections"][0]["targetInput"], "surface")
        bridge.set_material_parameters({**target, "parameters": {"diffuse": "#FF0000"}}, [], [], persist=False)
        color.setValue.assert_called_once_with((1.0, 0.0, 0.0, 0.6))
        color.setValue.side_effect = None
        color.setValue.return_value = True
        with self.assertRaisesRegex(RuntimeError, "did not apply"):
            bridge.set_material_parameters({**target, "parameters": {"diffuse": "#00FF00"}}, [], [], persist=False)
        graph.getMaterialName.return_value = "Blue"
        bridge.rename_material({**target, "newName": "Blue",
                                "outputScenePath": os.path.join(self.out_dir, "blue.bip")}, [], [])
        root.setName.assert_called_once_with("Blue")
        shader.setName.assert_not_called()

    def test_keyshot14_graph_edges_use_ids_and_input_edges(self):
        graph, root, shader, texture, edge = (Mock() for _ in range(5))
        bridge.lux.getMaterialGraph = lambda name: graph
        bridge.lux.SHADER_TYPE_COLOR_INVERT = "lux_color_invert"
        graph.getRoot.return_value = root
        root.getID.return_value, shader.getID.return_value, texture.getID.return_value = 1, 2, 3
        root.getInputEdge.return_value.getSourceNode.return_value = shader
        graph.newNode.return_value = texture
        graph.getNodeFromID.side_effect = {2: shader, 3: texture}.__getitem__
        shader.getInputEdge.side_effect = [RuntimeError("No input edge"), edge]
        port = {"targetNode": "surface", "targetInput": "diffuse"}
        data = {"materialName": "Mat_A", "outputScenePath": os.path.join(self.out_dir, "node.bip"),
                "operations": [{"action": "add_node", "nodeId": "invert", "nodeType": "ColorInvert"},
                               {"action": "connect", "sourceNode": "invert", **port},
                               {"action": "disconnect", **port}, {"action": "remove_node", "nodeId": "invert"}]}
        bridge.edit_material_graph(data, [], [])
        graph.newNode.assert_called_once_with("lux_color_invert")
        graph.newEdge.assert_called_once_with(3, 2, "diffuse")
        graph.removeEdge.assert_called_once_with(edge)
        graph.removeNode.assert_called_once_with(3)
        data["operations"] = [{"action": "remove_node", "nodeId": "root"}]
        with self.assertRaisesRegex(RuntimeError, "Cannot remove"):
            bridge.edit_material_graph(data, [], [])

    def test_surface_may_be_replaced_but_not_left_disconnected(self):
        graph, root, shader, edge = (Mock() for _ in range(4))
        bridge.lux.getMaterialGraph = lambda name: graph
        root.getID.return_value, shader.getID.return_value = 1, 2
        graph.getRoot.return_value = root
        graph.getNodeFromID.side_effect = {1: root, 2: shader}.__getitem__
        edge.getSourceNode.return_value = shader
        port = {"targetNode": "root", "targetInput": "surface"}
        operations = [{"action": "disconnect", **port}]
        dest = os.path.join(self.out_dir, "replaced.bip")
        args = {"materialName": "Mat_A", "outputScenePath": dest, "operations": operations}
        root.getInputEdge.side_effect = [edge, None]
        with self.assertRaisesRegex(RuntimeError, "surface"):
            bridge.edit_material_graph(args, [], [])
        self.assertFalse(os.path.exists(dest))
        operations.append({"action": "connect", "sourceNode": "2", **port})
        root.getInputEdge.side_effect = [edge, None, edge]
        bridge.edit_material_graph(args, [], [])
        self.assertEqual(self.saved_scenes, [dest])

    def test_setup_failures_count_each_camera_and_keep_the_next_variant(self):
        for discover in [False, True]:
            with self.subTest(discover=discover):
                cameras = {"renderAllCameras": True} if discover else {"cameras": ["Hero", "Side"]}
                result = bridge.render_variants({
                    "scenePath": self.scene_path, "outputDir": os.path.join(self.out_dir, str(discover)),
                    "variants": [{"name": "bad", "_setupError": "Material preset not found"},
                                 {"name": "missing", "environmentName": "Absent"}, {"name": "last"}],
                    **cameras,
                }, [], [])
                self.assertEqual((result["total"], result["failed"], result["succeeded"]), (6, 4, 2))
                self.assertEqual([r["camera"] for r in result["results"]], ["Hero", "Side"] * 3)
                self.assertEqual([r["ok"] for r in result["results"]], [False] * 4 + [True] * 2)

    def test_stop_after_bad_setup_keeps_successes_and_skips_each_remaining_camera(self):
        files = []
        result = bridge.render_variants({
            "scenePath": self.scene_path, "outputDir": self.out_dir, "renderAllCameras": True,
            "variants": [{"name": "first"}, {"name": "bad", "_setupError": "Material preset not found"},
                         {"name": "last"}], "continueOnError": False,
        }, files, [])
        self.assertEqual((result["total"], result["succeeded"], result["failed"], result["skipped"]), (6, 2, 2, 2))
        self.assertEqual(len(files), 2)
        self.assertTrue(all(os.path.isfile(p) for p in files))
        self.assertTrue(all(r["skipped"] for r in result["results"][-2:]))

    def test_stop_mid_variant_skips_all_remaining_views(self):
        result = bridge.render_variants({
            "scenePath": self.scene_path, "outputDir": self.out_dir, "cameras": ["Hero", "Missing", "Side"],
            "variants": [{"name": "A"}, {"name": "B"}], "continueOnError": False,
        }, [], [])
        self.assertEqual((result["total"], result["succeeded"], result["failed"], result["skipped"]), (6, 1, 1, 4))

    def test_failed_reload_does_not_reuse_a_previous_variant(self):
        bridge.lux.openScene = lambda path: False
        result = bridge.render_variants({"scenePath": self.scene_path, "outputDir": self.out_dir,
                                         "variants": [{"name": "One"}, {"name": "Two"}]}, [], [])
        self.assertEqual((result["succeeded"], result["failed"]), (1, 1))
        self.assertEqual(len(self.rendered_files), 1)

    def test_fit_camera_standalone(self):
        out_bip = os.path.join(self.out_dir, "fit.bip")
        outputs, warnings = [], []
        res = bridge.fit_camera(
            {
                "scenePath": self.scene_path,
                "cameraName": "Hero",
                "width": 1600,
                "height": 1200,
                "padding": 0.15,
                "outputScenePath": out_bip,
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(res["frame"]["padding"], 0.15)
        self.assertEqual(outputs, [out_bip])

    def test_render_variants_matrix_reloads_scene_between_variants(self):
        outputs, warnings = [], []
        res = bridge.render_variants(
            {
                "scenePath": self.scene_path,
                "outputDir": self.out_dir,
                "cameras": ["Hero", "Side"],
                "variants": [
                    {
                        "name": "Midnight Black",
                        "materialParameters": [
                            {"materialName": "Mat_A", "parameters": {"diffuse": "#000000", "roughness": 0.4}}
                        ],
                    },
                    {
                        "name": "Silver Pro",
                        "materialAssignments": [
                            {"objectName": "Cap", "materialName": "Brushed Aluminum"}
                        ],
                        "backgroundColor": "#FFFFFF",
                    },
                ],
                "defaults": self._defaults(),
            },
            outputs,
            warnings,
        )
        self.assertEqual(res["total"], 4)
        self.assertEqual(res["succeeded"], 4)
        self.assertEqual(res["failed"], 0)
        self.assertEqual(len(self.opened_scenes), 1)
        self.assertEqual(len(outputs), 4)
        self.assertEqual(self.alpha, [False, False])


if __name__ == "__main__":
    unittest.main()
