import json
import math
import os
import re
import sys
import tempfile
import traceback

try:
    import lux
except Exception as exc:
    lux = None
    LUX_IMPORT_ERROR = exc
else:
    LUX_IMPORT_ERROR = None


def main():
    args_path = sys.argv[-2]
    result_path = sys.argv[-1]

    with open(args_path, "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    warnings = []
    output_files = []

    try:
        if lux is None:
            raise RuntimeError("Could not import KeyShot lux module: %s" % LUX_IMPORT_ERROR)

        operation = payload.get("operation")
        if operation == "status":
            data = status()
        elif operation == "inspect_scene":
            data = inspect_scene()
        elif operation == "list_cameras":
            data = list_cameras()
        elif operation == "list_environments":
            data = list_environments()
        elif operation == "list_materials":
            data = list_materials(payload)
        elif operation == "get_material":
            data = get_material(payload, warnings)
        elif operation == "render":
            data = render(payload, output_files, warnings)
        elif operation == "batch_render":
            data = batch_render(payload, output_files, warnings)
        elif operation == "render_all_cameras":
            data = render_all_cameras(payload, output_files, warnings)
        elif operation == "render_variants":
            data = render_variants(payload, output_files, warnings)
        elif operation == "product_render":
            data = product_render(payload, output_files, warnings)
        elif operation == "import_model":
            data = import_model(payload, output_files, warnings)
        elif operation == "set_visibility":
            data = set_visibility(payload, output_files, warnings)
        elif operation == "apply_material":
            data = apply_material(payload, output_files, warnings)
        elif operation == "set_material_parameters":
            data = set_material_parameters(payload, output_files, warnings)
        elif operation == "rename_material":
            data = rename_material(payload, output_files, warnings)
        elif operation == "edit_material_graph":
            data = edit_material_graph(payload, output_files, warnings)
        elif operation == "set_camera":
            data = set_camera(payload, output_files, warnings)
        elif operation == "set_standard_camera":
            data = set_standard_camera(payload, output_files, warnings)
        elif operation == "fit_camera":
            data = fit_camera(payload, output_files, warnings)
        elif operation == "set_environment":
            data = set_environment(payload, output_files, warnings)
        elif operation == "save_scene":
            data = save_scene(payload, output_files, warnings)
        else:
            raise RuntimeError("Unsupported operation: %s" % operation)

        operation_error = None
        if operation == "render_all_cameras" and data.get("failed", 0) > 0:
            operation_error = "%s of %s camera render(s) failed." % (data["failed"], data["total"])
        elif operation == "render_variants" and data.get("failed", 0) > 0:
            operation_error = "%s of %s variant render(s) failed." % (data["failed"], data["total"])
            failed = [r for r in data["results"] if r["error"]]
            if failed:
                first = next((r for r in failed if r.get("usage")), failed[0])
                operation_error += " " + first["error"]
        elif operation == "product_render":
            operation_error = data.get("operationError")
        write_result(result_path, operation_error is None, data, output_files, warnings, operation_error)
    except SharedMaterialError as exc:
        write_result(result_path, False, exc.details, output_files, warnings, str(exc))
    except Exception as exc:
        warnings.append(traceback.format_exc())
        write_result(result_path, False, None, output_files, warnings, str(exc))


def status():
    return {
        "version": first_success(
            lambda: lux.getKeyShotVersion(),
            lambda: lux.getVersion(),
            lambda: lux.version(),
            default=None,
        ),
        "isHeadless": first_success(
            lambda: lux.isHeadless(),
            lambda: lux.is_headless(),
            default=True,
        ),
        "availableFunctions": sorted([name for name in dir(lux) if not name.startswith("_")]),
    }


def inspect_scene():
    objects = [dict(describe_object(obj), path=path) for obj, path in scene_objects()]
    cameras = [serialize_value(camera) for camera in safe_list_call("getCameras")]
    model_sets = [serialize_value(model_set) for model_set in safe_list_call("getModelSets")]
    environments = [serialize_value(environment) for environment in safe_list_call("getEnvironments")]
    materials = []

    seen = set()
    for obj in objects:
        material = obj.get("material")
        key = json.dumps(material, sort_keys=True, default=str)
        if material is not None and key not in seen:
            seen.add(key)
            materials.append(material)

    return {
        "objects": objects,
        "cameras": cameras,
        "materials": materials,
        "modelSets": model_sets,
        "environments": environments,
        "externalFiles": serialize_value(first_success(lambda: lux.getExternalFiles(), default=[])),
    }


def list_cameras():
    names = camera_names()
    return {"cameras": names, "count": len(names)}


def camera_names():
    raw = safe_list_call("getCameras")
    names = []
    for camera in raw:
        if isinstance(camera, str):
            name = camera
        else:
            name = first_success(
                lambda camera=camera: camera.getName(),
                lambda camera=camera: camera.name(),
                lambda camera=camera: camera.name,
                default=None,
            )
        if name is None:
            name = repr(camera)
        names.append(str(name))
    return names


def check_render_file(filename, extension):
    # Detect interrupted writes before publishing; this is not a full decoder.
    if os.path.islink(filename) or not os.path.isfile(filename) or os.path.getsize(filename) < 16:
        raise RuntimeError("Incomplete render: missing or empty image.")
    with open(filename, "rb") as image:
        header = image.read(16)
        image.seek(-12, os.SEEK_END)
        trailer = image.read()
    if extension == ".png":
        valid = (header == b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" and
                 trailer == b"\x00\x00\x00\x00IEND\xaeB\x60\x82")
    elif extension in (".jpg", ".jpeg"):
        valid = header.startswith(b"\xff\xd8") and trailer.endswith(b"\xff\xd9")
    elif extension in (".tif", ".tiff"):
        valid = header.startswith((b"II*\x00", b"MM\x00*", b"II+\x00", b"MM\x00+"))
    else:
        valid = header.startswith(b"\x76\x2f\x31\x01")
    if not valid:
        raise RuntimeError("Incomplete render: invalid or truncated %s image." % extension)


def publish_render(payload, output_path, width, height, render_options, warnings):
    # Keep the staging file on the destination volume, so publication is atomic.
    parent = os.path.realpath(os.path.dirname(os.path.abspath(output_path)))
    extension = os.path.splitext(output_path)[1].lower() or "." + (payload.get("format") or "png")
    if extension not in (".png", ".jpg", ".jpeg", ".tif", ".tiff", ".exr"):
        raise RuntimeError("Unsupported render file extension: %s" % extension)
    stage = (payload.get("defaults") or {}).get("renderStageDir")
    if stage and (os.path.islink(stage) or not same_file(os.path.dirname(os.path.realpath(stage)), parent)):
        raise RuntimeError("Render staging directory must be inside the destination directory.")
    directory = stage or tempfile.mkdtemp(dir=parent, prefix=".keyshot-mcp-render-")
    temporary = os.path.join(directory, "frame" + extension)
    if os.path.lexists(temporary):
        raise RuntimeError("Render staging file already exists.")
    try:
        render_image(temporary, width, height, render_options)
        check_render_file(temporary, extension)
        assert_output_file_safe(output_path, payload, "outputPath")
        if payload.get("overwrite") is True:
            os.replace(temporary, output_path)
        elif os.name == "nt":
            os.rename(temporary, output_path)  # Windows refuses an existing destination.
        else:
            os.link(temporary, output_path)  # POSIX rename would overwrite a racing writer.
    finally:
        try:
            if os.path.lexists(temporary):
                os.unlink(temporary)
            if not stage:
                os.rmdir(directory)
        except OSError as exc:
            warnings.append("Could not clean temporary render %s: %s" % (temporary, exc))


def render(payload, output_files, warnings):
    output_path = payload.get("outputPath") or default_output_path(payload, "render", payload.get("format") or "png")
    assert_output_file_safe(output_path, payload, "outputPath")
    ensure_parent(output_path)

    camera = payload.get("camera")
    if camera:
        if not callable(getattr(lux, "getCameras", None)) or not callable(getattr(lux, "setCamera", None)):
            raise RuntimeError("Camera selection is unsupported: lux.getCameras and lux.setCamera are required")
        if camera not in camera_names():
            raise RuntimeError("Camera not found: %s" % camera)
        call_non_false_variants(
            "select render camera",
            lambda: lux.setCamera(camera),
            lambda: lux.setCamera(str(camera)),
        )

    width = payload.get("width") or 1920
    height = payload.get("height") or 1080
    samples = payload.get("samples")
    max_time = payload.get("maxTimeSeconds")

    if samples is not None and max_time is not None:
        raise RuntimeError("samples and maxTimeSeconds cannot be used together; choose one render mode.")

    alpha = payload.get("transparentBackground")
    if alpha is None and payload.get("backgroundColor") is not None:
        alpha = False
    extension = os.path.splitext(output_path)[1].lower().lstrip(".") or payload.get("format")
    if extension in ("jpg", "jpeg"):
        if alpha:
            raise RuntimeError("JPEG cannot have a transparent background. Choose PNG or turn off transparency.")
        alpha = None
    render_options = build_render_options(samples, max_time, alpha)
    publish_render(payload, output_path, width, height, render_options, warnings)

    output_files.append(output_path)
    return {
        "rendered": output_path,
        "width": width,
        "height": height,
        "samples": samples,
        "maxTimeSeconds": max_time,
        "qualityPreset": payload.get("qualityPreset"),
    }


def render_image(filename, width, height, options):
    # Retry only signature mismatches, never a failed or partially written render.
    calls = (
        (lambda: lux.renderImage(filename, width, height), lambda: lux.renderImage(filename))
        if options is None else (
            lambda: lux.renderImage(filename, width, height, opts=options),
            lambda: lux.renderImage(filename, width, height, options),
            lambda: lux.renderImage(filename, opts=options),
        )
    )
    for index, call in enumerate(calls):
        try:
            if call() is False:
                raise RuntimeError("Incomplete render: KeyShot returned false.")
            return
        except TypeError:
            if index == len(calls) - 1 or os.path.lexists(filename):
                raise


def batch_render(payload, output_files, warnings):
    scene_path = payload.get("scenePath")
    output_dir = payload.get("outputDir")
    cameras = payload.get("cameras") or []
    width = payload.get("width") or 1920
    height = payload.get("height") or 1080
    image_format = payload.get("format") or "png"
    overwrite = bool(payload.get("overwrite", False))

    if not scene_path:
        raise RuntimeError("scenePath is required")
    if not output_dir:
        raise RuntimeError("outputDir is required")
    if not cameras:
        raise RuntimeError("cameras must contain at least one camera name")

    os.makedirs(output_dir, exist_ok=True)
    rendered = []
    used_stems = set()

    for camera in cameras:
        output_path = unique_camera_output_path(output_dir, camera, image_format, used_stems)
        if os.path.exists(output_path) and not overwrite:
            raise RuntimeError("Output already exists and overwrite is false: %s" % output_path)

        render_payload = dict(payload)
        render_payload["camera"] = camera
        render_payload["outputPath"] = output_path
        render_payload["width"] = width
        render_payload["height"] = height
        render_payload["format"] = image_format

        result = render(render_payload, output_files, warnings)
        rendered.append({"camera": camera, "outputPath": result.get("rendered")})

    return {
        "scenePath": scene_path,
        "outputDir": output_dir,
        "cameras": cameras,
        "rendered": rendered,
        "width": width,
        "height": height,
        "format": image_format,
    }


def render_all_cameras(payload, output_files, warnings):
    scene_path = payload.get("scenePath")
    if not scene_path:
        raise RuntimeError("scenePath is required")
    return render_all_cameras_current(payload, output_files, warnings)


def render_all_cameras_current(payload, output_files, warnings):
    scene_path = payload.get("scenePath")
    output_dir = payload.get("outputDir")
    discovered_cameras = camera_names()
    excluded_cameras = [name for name in discovered_cameras if name.lower() == "last_active"]
    cameras = [name for name in discovered_cameras if name.lower() != "last_active"]
    width = payload.get("width") or 1920
    height = payload.get("height") or 1080
    image_format = payload.get("format") or "png"
    overwrite = bool(payload.get("overwrite", False))
    continue_on_error = payload.get("continueOnError", True) is not False

    if not output_dir:
        raise RuntimeError("outputDir is required")
    if not cameras:
        raise RuntimeError("No cameras were found in the scene.")

    if excluded_cameras:
        warnings.append("Skipped KeyShot internal camera placeholder(s): %s" % ", ".join(excluded_cameras))

    os.makedirs(output_dir, exist_ok=True)
    results = []
    used_stems = set()
    stopped = False

    for index, camera in enumerate(cameras):
        output_path = unique_camera_output_path(output_dir, camera, image_format, used_stems)
        if stopped:
            results.append(camera_render_result(index, camera, output_path, False, None, True))
            continue

        try:
            if os.path.exists(output_path) and not overwrite:
                raise RuntimeError("Output already exists and overwrite is false: %s" % output_path)

            render_payload = dict(payload)
            render_payload["camera"] = camera
            render_payload["outputPath"] = output_path
            render_payload["width"] = width
            render_payload["height"] = height
            render_payload["format"] = image_format
            rendered = render(render_payload, output_files, warnings)
            results.append(camera_render_result(index, camera, rendered.get("rendered"), True, None, False))
        except Exception as exc:
            error = str(exc)
            warnings.append("Camera %s (%s) failed: %s" % (index, camera, error))
            results.append(camera_render_result(index, camera, output_path, False, error, False))
            if not continue_on_error:
                stopped = True

    succeeded = len([item for item in results if item["ok"]])
    failed = len([item for item in results if not item["ok"] and not item["skipped"]])
    skipped = len([item for item in results if item["skipped"]])
    return {
        "scenePath": scene_path,
        "outputDir": output_dir,
        "cameras": cameras,
        "excludedCameras": excluded_cameras,
        "total": len(cameras),
        "succeeded": succeeded,
        "failed": failed,
        "skipped": skipped,
        "continueOnError": continue_on_error,
        "results": results,
        "width": width,
        "height": height,
        "format": image_format,
    }


def camera_render_result(index, camera, output_path, ok, error, skipped):
    return {
        "index": index,
        "camera": camera,
        "outputPath": output_path,
        "ok": ok,
        "error": error,
        "skipped": skipped,
    }


def unique_camera_output_path(output_dir, camera, image_format, used_stems):
    base = safe_filename(camera)
    stem = base
    suffix = 2
    while stem.lower() in used_stems:
        stem = "%s-%s" % (base, suffix)
        suffix += 1
    used_stems.add(stem.lower())
    return os.path.join(output_dir, "%s.%s" % (stem, image_format))


def product_render(payload, output_files, warnings):
    stages = []
    source_type = "model" if payload.get("modelPath") else "scene"
    source_path = payload.get("modelPath") or payload.get("scenePath")
    result = {
        "sourceType": source_type,
        "sourcePath": source_path,
        "savedScene": None,
        "renderMode": payload.get("renderMode") or "single",
        "renders": [],
        "materialAssignments": [],
        "camera": None,
        "environment": None,
        "stages": stages,
        "operationError": None,
    }

    try:
        if source_type == "model":
            source_data = import_model_current(payload, warnings)
        else:
            if not source_path:
                raise RuntimeError("scenePath is required")
            source_data = {"openedScene": source_path}
        stages.append(product_stage("source", True, source_data))
    except Exception as exc:
        return product_failure(result, stages, "source", exc, warnings)

    assignments = payload.get("materialAssignments") or []
    try:
        applied_materials = [apply_material_current(assignment, warnings) for assignment in assignments]
        result["materialAssignments"] = applied_materials
        stages.append(product_stage("materials", True, applied_materials, len(assignments) == 0))
    except Exception as exc:
        return product_failure(result, stages, "materials", exc, warnings)

    try:
        camera_data = configure_product_camera(payload, output_files, warnings)
        result["camera"] = camera_data
        stages.append(product_stage("camera", True, camera_data, camera_data is None))
    except Exception as exc:
        return product_failure(result, stages, "camera", exc, warnings)

    environment_requested = any(
        payload.get(name) is not None
        for name in ("environmentName", "environmentPath", "brightness", "rotation", "backgroundColor")
    )
    try:
        environment_data = set_environment(payload, output_files, warnings, persist=False) if environment_requested else None
        result["environment"] = environment_data
        stages.append(product_stage("environment", True, environment_data, not environment_requested))
    except Exception as exc:
        return product_failure(result, stages, "environment", exc, warnings)

    output_scene_path = payload.get("outputScenePath")
    try:
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        result["savedScene"] = output_scene_path
        stages.append(product_stage("save", True, {"savedScene": output_scene_path}))
    except Exception as exc:
        return product_failure(result, stages, "save", exc, warnings)

    try:
        if result["renderMode"] == "allCameras":
            render_payload = dict(payload)
            render_payload["_protectedInputPaths"] = input_file_paths(payload)
            render_payload["scenePath"] = output_scene_path
            render_data = render_all_cameras_current(render_payload, output_files, warnings)
            result["renders"] = render_data.get("results", [])
            render_ok = render_data.get("failed", 0) == 0
            stages.append(product_stage("render", render_ok, render_data))
            if not render_ok:
                result["operationError"] = "%s of %s camera render(s) failed." % (
                    render_data.get("failed", 0),
                    render_data.get("total", 0),
                )
        else:
            output_path = payload.get("outputPath")
            if not output_path:
                raise RuntimeError("outputPath is required for single render mode")
            if os.path.exists(output_path) and not payload.get("overwrite", False):
                raise RuntimeError("Output already exists and overwrite is false: %s" % output_path)
            render_payload = dict(payload)
            if payload.get("cameraName"):
                render_payload["camera"] = payload.get("cameraName")
            render_data = render(render_payload, output_files, warnings)
            result["renders"] = [{"camera": render_payload.get("camera"), "outputPath": render_data["rendered"], "ok": True}]
            stages.append(product_stage("render", True, render_data))
    except Exception as exc:
        return product_failure(result, stages, "render", exc, warnings)

    return result


def configure_product_camera(payload, output_files, warnings):
    camera_name = payload.get("cameraName")
    standard_view = payload.get("standardView")
    transform_requested = payload.get("position") is not None
    lens_requested = any(payload.get(name) is not None for name in ("distance", "fieldOfView", "focalLength"))

    if standard_view:
        standard_data = set_standard_camera(payload, output_files, warnings, persist=False)
        if lens_requested:
            lens_payload = {
                "cameraName": camera_name,
                "distance": payload.get("distance"),
                "fieldOfView": payload.get("fieldOfView"),
                "focalLength": payload.get("focalLength"),
            }
            lens_data = set_camera(lens_payload, output_files, warnings, persist=False)
            standard_data.update({
                "distance": lens_data.get("distance"),
                "fieldOfView": lens_data.get("fieldOfView"),
                "focalLength": lens_data.get("focalLength"),
            })
        standard_data["presetName"] = payload.get("cameraPresetName")
        if payload.get("_fitProductCamera"):
            standard_data["fit"] = fit_product_camera(payload)
        return standard_data

    if transform_requested or lens_requested:
        camera_data = set_camera(payload, output_files, warnings, persist=False)
        camera_data["presetName"] = payload.get("cameraPresetName")
        return camera_data

    if camera_name:
        if camera_name not in camera_names():
            raise RuntimeError("Camera not found: %s" % camera_name)
        call_non_false_variants("activate camera", lambda: lux.setCamera(camera_name))
        return {"cameraName": camera_name, "selected": True}

    return None


def product_camera_frame(bounds, position, look_at, up, field_of_view, width, height, padding=0.1):
    def vector(value):
        if all(hasattr(value, axis) for axis in ("x", "y", "z")):
            components = (getattr(value, axis) for axis in ("x", "y", "z"))
            result = tuple(float(component() if callable(component) else component) for component in components)
        else:
            result = tuple(float(value[i]) for i in range(3))
        if not all(math.isfinite(component) for component in result):
            raise RuntimeError("Camera framing requires finite scene bounds and camera vectors")
        return result

    def dot(a, b):
        return sum(a[i] * b[i] for i in range(3))

    def unit(value):
        length = math.sqrt(dot(value, value))
        if length <= 1e-12:
            raise RuntimeError("Camera framing requires a nonzero camera direction and up vector")
        return tuple(component / length for component in value)

    def cross(a, b):
        return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

    lower, upper = (vector(bound) for bound in bounds)
    if any(lower[i] > upper[i] for i in range(3)) or max(upper[i] - lower[i] for i in range(3)) <= 1e-12:
        raise RuntimeError("Camera framing requires a nonempty scene bounding box")
    field_of_view, width, height = float(field_of_view), float(width), float(height)
    if not all(math.isfinite(value) for value in (field_of_view, width, height)) or not (
        0 < field_of_view < 180 and width > 0 and height > 0
    ):
        raise RuntimeError("Camera framing requires valid field of view and render dimensions")
    position, look_at, up = vector(position), vector(look_at), vector(up)
    backward = unit(tuple(position[i] - look_at[i] for i in range(3)))
    right = unit(cross(up, backward))
    vertical = unit(cross(backward, right))
    center = tuple((lower[i] + upper[i]) / 2 for i in range(3))
    padding = float(padding)
    if not math.isfinite(padding) or not (0.0 <= padding < 0.45):
        raise RuntimeError("Camera framing padding must be between 0 and 0.45")
    # KeyShot's perspective FOV is horizontal. Reserve padding on every edge.
    tan_horizontal = math.tan(math.radians(field_of_view) / 2) * (1.0 - 2.0 * padding)
    tan_vertical = tan_horizontal * height / width
    distance = 0.0
    for x in (lower[0], upper[0]):
        for y in (lower[1], upper[1]):
            for z in (lower[2], upper[2]):
                offset = tuple(value - center[i] for i, value in enumerate((x, y, z)))
                distance = max(distance, dot(offset, backward) + max(
                    abs(dot(offset, right)) / tan_horizontal,
                    abs(dot(offset, vertical)) / tan_vertical,
                ))
    return {
        "position": tuple(center[i] + backward[i] * distance for i in range(3)),
        "lookAt": center,
        "distance": distance,
        "bounds": (lower, upper),
        "padding": padding,
        "width": width,
        "height": height,
    }


def fit_product_camera(payload):
    required = ("getSceneTree", "getCameraPosition", "getCameraLookAt", "getCameraUp",
                "getCameraFieldOfView", "getCameraLens", "setCameraLookAt", "setCameraPosition")
    if any(not callable(getattr(lux, name, None)) for name in required):
        raise RuntimeError("KeyShot API does not support automatic product camera framing")
    lens = lux.getCameraLens()
    if lens.get("lens") != getattr(lux, "CAMERA_TYPE_PERSPECTIVE", None):
        raise RuntimeError("Automatic product camera framing supports perspective cameras only; specify a camera distance")
    frame = product_camera_frame(
        lux.getSceneTree().getBoundingBox(world=True), lux.getCameraPosition(),
        lux.getCameraLookAt(), lux.getCameraUp(), lux.getCameraFieldOfView(),
        payload["width"], payload["height"],
    )
    call_non_false_variants("frame camera target", lambda: lux.setCameraLookAt(pt=frame["lookAt"]))
    call_non_false_variants("frame camera position", lambda: lux.setCameraPosition(pos=frame["position"]))
    call_non_false_variants("save framed camera", lambda: lux.saveCamera(), lambda: lux.saveCamera(payload["cameraName"]))
    return frame


def product_stage(name, ok, data=None, skipped=False, error=None):
    return {"name": name, "ok": ok, "skipped": skipped, "data": data, "error": error}


def product_failure(result, stages, stage_name, error, warnings):
    message = "Product render stage '%s' failed: %s" % (stage_name, error)
    stages.append(product_stage(stage_name, False, error=str(error)))
    warnings.append(message)
    result["operationError"] = message
    return result


def import_model(payload, output_files, warnings):
    data = import_model_current(payload, warnings)
    output_scene_path = payload.get("outputScenePath")
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    data["savedScene"] = output_scene_path
    return data


def import_model_current(payload, warnings):
    model_path = payload.get("modelPath")
    base_scene_path = payload.get("baseScenePath")
    if not model_path or not os.path.exists(model_path):
        raise RuntimeError("Model file not found: %s" % model_path)

    if base_scene_path:
        if not os.path.exists(base_scene_path):
            raise RuntimeError("Base scene file not found: %s" % base_scene_path)
        open_scene(base_scene_path, warnings)
    else:
        new_scene(warnings)

    import_option_names = {
        "centerGeometry": "center_geometry",
        "snapToGround": "snap_to_ground",
        "adjustCameraLookAt": "adjust_camera_look_at",
        "adjustEnvironment": "adjust_environment",
    }
    requested_options = {
        option_name: payload[payload_name]
        for payload_name, option_name in import_option_names.items()
        if payload_name in payload and payload[payload_name] is not None
    }

    if requested_options:
        get_import_options = getattr(lux, "getImportOptions", None)
        if not callable(get_import_options):
            raise RuntimeError(
                "Advanced import options are unsupported because KeyShot lux.getImportOptions is not available."
            )
        options = call_variants(
            "read import options",
            lambda: get_import_options(ext=os.path.splitext(model_path)[1], getDefaults=True),
            lambda: get_import_options(os.path.splitext(model_path)[1], True),
            lambda: get_import_options(),
        )
        if not isinstance(options, dict):
            raise RuntimeError("KeyShot did not return a usable import options dictionary.")
        options.update(requested_options)
        call_variants(
            "import model with options",
            lambda: lux.importFile(model_path, opts=options),
            lambda: lux.importFile(model_path, False, True, options),
        )
    else:
        call_variants(
            "import model",
            lambda: lux.importFile(model_path),
            lambda: lux.importFile(str(model_path)),
        )
    return {
        "importedModel": model_path,
        "baseScene": base_scene_path,
        "importOptions": requested_options,
    }


def open_scene(scene_path, warnings):
    call_non_false_variants(
        "open base scene",
        lambda: lux.openScene(scene_path),
        lambda: lux.openFile(scene_path),
        lambda: lux.loadScene(scene_path),
        lambda: lux.openProject(scene_path),
    )


def new_scene(warnings):
    try:
        call_variants(
            "create new scene",
            lambda: lux.newScene(),
            lambda: lux.createScene(),
            lambda: lux.newProject(),
        )
    except RuntimeError:
        warnings.append("Started import into the current KeyShot scene (could not create a new scene).")


def apply_material(payload, output_files, warnings):
    data = apply_material_current(payload, warnings)
    output_scene_path = payload.get("outputScenePath")
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    data["savedScene"] = output_scene_path
    return data


def apply_material_current(payload, warnings):
    target = find_object(payload.get("objectName"), payload.get("objectPath"))
    if target is None:
        raise RuntimeError("Object not found. Provide a valid objectName or objectPath.")

    material = resolve_material(payload.get("materialName"), payload.get("materialPath"), warnings)
    target_id = first_success(lambda: target.getID(), default=None)
    previous_material = read_object_material(target, target_id, required=False)
    call_non_false_variants(
        "set object material",
        lambda: lux.setObjectMaterial(mat=material, obj=target_id if target_id is not None else target),
        lambda: (lux.setObjectMaterial(material, target_id) if target_id is not None
                 else lux.setObjectMaterial(target, material)),
    )

    if hasattr(lux, "sync"):
        lux.sync()
    applied_material = read_object_material(target, target_id)
    if not material_assignment_matches(applied_material, material):
        raise RuntimeError(
            "Material assignment not applied: requested '%s', actual '%s'. "
            "The output scene was not saved." % (material, applied_material)
        )

    return {
        "object": describe_object(target),
        "material": serialize_value(material),
        "appliedMaterial": applied_material,
        "previousMaterial": previous_material,
        "presetName": payload.get("presetName"),
    }


def set_camera(payload, output_files, warnings, persist=True):
    output_scene_path = payload.get("outputScenePath")
    camera_name = payload.get("cameraName") or "MCP Camera"
    position = payload.get("position")
    look_at = payload.get("lookAt")
    up = payload.get("up") or [0, 1, 0]
    distance = payload.get("distance")
    field_of_view = payload.get("fieldOfView")
    focal_length = payload.get("focalLength")

    if (position is None) != (look_at is None):
        raise RuntimeError("position and lookAt must be provided together")
    if field_of_view is not None and focal_length is not None:
        raise RuntimeError("fieldOfView and focalLength cannot be used together")
    if position is None and distance is None and field_of_view is None and focal_length is None:
        raise RuntimeError("No supported camera change was requested.")
    direction = (
        tuple(look_at[index] - position[index] for index in range(3))
        if position is not None
        else None
    )

    existing_camera = camera_name in camera_names()
    if existing_camera and hasattr(lux, "setCamera"):
        call_non_false_variants("activate camera", lambda: lux.setCamera(camera_name))

    if existing_camera:
        camera = first_camera_object(
            lambda: lux.getCamera(camera_name),
            lambda: lux.getCamera(),
        )
    else:
        camera = first_camera_object(
            lambda: lux.newCamera(camera_name),
            lambda: lux.createCamera(camera_name),
            lambda: lux.getCamera(camera_name),
            lambda: lux.getCamera(),
        )

    if camera is not None and position is not None:
        # Object-level API is available: drive the camera object directly.
        call_variants("set camera look-at", lambda: camera.setLookAt(tuple(look_at)))
        call_variants("set camera position", lambda: camera.setPosition(tuple(position)))
        if hasattr(camera, "setDirection"):
            call_variants("set camera direction", lambda: camera.setDirection(direction))
        call_variants("set camera up", lambda: camera.setUp(tuple(up)))
    elif position is not None:
        # No camera object could be obtained: fall back to the lux-level setters,
        # which operate on the active camera. Existing named cameras are activated
        # first. Missing cameras are saved under their new name after the transform
        # is set; saveCamera is a snapshot operation, not a camera constructor.
        call_variants(
            "set camera look-at",
            lambda: lux.setCameraLookAt(pt=tuple(look_at)),
            lambda: lux.setCameraLookAt(0, tuple(look_at)),
            lambda: lux.setCameraLookAt(camera_name, tuple(look_at)),
        )
        call_variants(
            "set camera position",
            lambda: lux.setCameraPosition(pos=tuple(position)),
            lambda: lux.setCameraPosition(tuple(position)),
            lambda: lux.setCameraPosition(camera_name, tuple(position)),
        )
        if hasattr(lux, "setCameraDirection"):
            call_variants(
                "set camera direction",
                lambda: lux.setCameraDirection(dir=direction),
                lambda: lux.setCameraDirection(direction),
            )
        call_variants(
            "set camera up",
            lambda: lux.setCameraUp(up=tuple(up)),
            lambda: lux.setCameraUp(tuple(up)),
            lambda: lux.setCameraUp(camera_name, tuple(up)),
        )
    if distance is not None:
        call_variants(
            "set camera distance",
            lambda: lux.setCameraDistance(dist=distance),
            lambda: lux.setCameraDistance(distance),
        )
    if field_of_view is not None:
        call_variants(
            "set camera field of view",
            lambda: lux.setCameraFieldOfView(deg=field_of_view),
            lambda: lux.setCameraFieldOfView(field_of_view),
        )
    if focal_length is not None:
        call_variants(
            "set camera focal length",
            lambda: lux.setCameraFocalLength(length=focal_length),
            lambda: lux.setCameraFocalLength(focal_length),
        )

    if hasattr(lux, "saveCamera"):
        try:
            call_variants(
                "save named camera",
                lambda: lux.saveCamera(),
                lambda: lux.saveCamera(camera_name),
            )
        except RuntimeError:
            warnings.append("The camera was updated, but this KeyShot version could not save the named view.")

    data = {
        "cameraName": camera_name,
        "position": position,
        "lookAt": look_at,
        "up": up,
        "distance": distance,
        "fieldOfView": field_of_view,
        "focalLength": focal_length,
    }
    if persist:
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        data["savedScene"] = output_scene_path
    return data


def set_standard_camera(payload, output_files, warnings, persist=True):
    output_scene_path = payload.get("outputScenePath")
    camera_name = payload.get("cameraName") or "MCP Camera"
    standard_view = str(payload.get("standardView") or "").lower()
    view_constants = {
        "front": "VIEW_FRONT",
        "back": "VIEW_BACK",
        "left": "VIEW_LEFT",
        "right": "VIEW_RIGHT",
        "top": "VIEW_TOP",
        "bottom": "VIEW_BOTTOM",
        "isometric": "VIEW_ISOMETRIC",
    }

    constant_name = view_constants.get(standard_view)
    if constant_name is None:
        raise RuntimeError("Unsupported standard camera view: %s" % standard_view)
    if not hasattr(lux, "setStandardView"):
        raise RuntimeError("KeyShot lux.setStandardView is not available.")
    if not hasattr(lux, constant_name):
        raise RuntimeError("KeyShot camera constant is not available: %s" % constant_name)

    if camera_name in camera_names():
        if not hasattr(lux, "setCamera"):
            raise RuntimeError("KeyShot cannot activate the existing camera: %s" % camera_name)
        call_non_false_variants("activate camera", lambda: lux.setCamera(camera_name))
    else:
        call_non_false_variants(
            "create camera",
            lambda: lux.newCamera(camera_name),
            lambda: lux.createCamera(camera_name),
        )

    call_variants("set standard camera view", lambda: lux.setStandardView(getattr(lux, constant_name)))
    call_variants(
        "save standard camera",
        lambda: lux.saveCamera(),
        lambda: lux.saveCamera(camera_name),
    )
    data = {
        "cameraName": camera_name,
        "standardView": standard_view,
    }
    if persist:
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        data["savedScene"] = output_scene_path
    return data


def select_environment(name, filename):
    if name and filename:
        raise RuntimeError("Choose either environmentName or environmentPath, not both.")
    if filename:
        if not os.path.isfile(filename):
            raise RuntimeError("Environment file not found: %s" % filename)
        env = active_environment()
        call_non_false_variants(
            "set environment file",
            lambda: env.setLightingEnvironment(filename),
            lambda: lux.setEnvironment(filename),
            lambda: lux.loadEnvironment(filename),
            lambda: lux.importEnvironment(filename),
        )
        active = first_non_none(lambda: active_environment().getLightingEnvironment(),
                                lambda: lux.getLightingEnvironment())
        if not isinstance(active, str) or not active or not same_file(active, filename):
            raise RuntimeError("Cannot verify active environment file: %s" % filename)
        return

    names = safe_list_call("getEnvironments")
    if names and all(isinstance(item, str) for item in names) and name not in names:
        raise RuntimeError("Environment not found in scene: %s" % name)
    call_non_false_variants(
        "set environment name",
        lambda: lux.setActiveEnvironment(name),
        lambda: lux.setEnvironment(name),
        lambda: lux.setEnvironmentByName(name),
    )
    env = active_environment()
    active = first_non_none(lambda: env.getName(), lambda: env.name(), lambda: env.name,
                            lambda: lux.getActiveEnvironmentName())
    if active != name:
        raise RuntimeError("Cannot verify active environment name: %s" % name)


def set_environment(payload, output_files, warnings, persist=True):
    output_scene_path = payload.get("outputScenePath")
    environment_name = payload.get("environmentName")
    environment_path = payload.get("environmentPath")
    brightness = payload.get("brightness")
    rotation = payload.get("rotation")
    background_color = payload.get("backgroundColor")

    changed = False
    if environment_path or environment_name:
        select_environment(environment_name, environment_path)
        changed = True

    if brightness is not None:
        environment = active_environment()
        if environment is not None and hasattr(environment, "setBrightness"):
            call_non_false_variants("set environment brightness", lambda: environment.setBrightness(brightness))
        else:
            call_non_false_variants(
                "set environment brightness",
                lambda: lux.setEnvironmentBrightness(brightness),
                lambda: lux.setEnvironmentPower(brightness),
            )
        actual = first_non_none(lambda: environment.getBrightness(), lambda: lux.getEnvironmentBrightness())
        if actual is not None and not math.isclose(actual, brightness, rel_tol=1e-5, abs_tol=1e-5):
            raise RuntimeError("Cannot verify active environment brightness.")
        changed = True

    if rotation is not None:
        environment = active_environment()
        if environment is not None and hasattr(environment, "setRotation"):
            call_non_false_variants("set environment rotation", lambda: environment.setRotation(rotation))
        else:
            call_non_false_variants(
                "set environment rotation",
                lambda: lux.setEnvironmentRotation(rotation),
                lambda: lux.rotateEnvironment(rotation),
            )
        actual = first_non_none(lambda: environment.getRotation(), lambda: lux.getEnvironmentRotation())
        if actual is not None and abs((actual - rotation + 180) % 360 - 180) > 0.001:
            raise RuntimeError("Cannot verify active environment rotation.")
        changed = True

    resolved_bg = None
    if background_color is not None:
        resolved_bg = parse_color_value(background_color)
        environment = active_environment()
        if environment is not None and hasattr(environment, "setBackgroundColor"):
            # KeyShot 14.1 truncates fractional environment RGB to integer bytes.
            use_bytes = byte_background(environment)
            color = tuple(linear_to_byte(c) for c in resolved_bg) if use_bytes else resolved_bg
            call_non_false_variants("set background color", lambda: environment.setBackgroundColor(color))
            if callable(getattr(environment, "getBackgroundColor", None)):
                actual = environment.getBackgroundColor()
                if not actual or len(actual) != 3 or not all(
                    math.isclose(a, b, abs_tol=1e-5) for a, b in zip(actual, color)
                ):
                    raise RuntimeError("KeyShot did not apply the requested background color.")
        else:
            call_non_false_variants(
                "set background color",
                lambda: lux.setBackgroundColor(resolved_bg),
                lambda: lux.setBackgroundColor(*resolved_bg),
                lambda: lux.setBackplateColor(resolved_bg),
            )
        if hasattr(lux, "setBackgroundType") and hasattr(lux, "BACKGROUND_COLOR"):
            call_non_false_variants("set background type", lambda: lux.setBackgroundType(lux.BACKGROUND_COLOR))
        changed = True

    if not changed:
        raise RuntimeError("No supported environment change was requested.")

    data = {
        "environmentName": environment_name,
        "environmentPath": environment_path,
        "brightness": brightness,
        "rotation": rotation,
        "backgroundColor": list(resolved_bg) if resolved_bg is not None else None,
    }
    if persist:
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        data["savedScene"] = output_scene_path
    return data


def active_environment():
    fn = getattr(lux, "getActiveEnvironment", None)
    if not callable(fn):
        return None
    try:
        return fn()
    except Exception:
        return None


def save_scene(payload, output_files, warnings):
    output_scene_path = payload.get("outputScenePath")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    return {"savedScene": output_scene_path}


def safe_list_call(name):
    fn = getattr(lux, name, None)
    if fn is None:
        return []
    value = fn()
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return value
    try:
        return list(value)
    except TypeError:
        return [value]


def scene_objects():
    raw = safe_list_call("getObjects")
    if not raw:
        return []
    # Older wrappers expose node objects; native KeyShot returns integer IDs.
    if all(not isinstance(obj, int) for obj in raw):
        return [(obj, describe_object(obj)["path"]) for obj in raw]
    root = first_non_none(lambda: lux.getSceneTree())
    if root is None:
        raise RuntimeError("Scene inspection is unsupported: getSceneTree is required to resolve object IDs.")
    wanted = set(raw)
    found = {}
    stack = [(root, "")]
    visited = set()
    while stack:
        node, path = stack.pop()
        node_id = node.getID()
        if node_id in visited:
            continue
        visited.add(node_id)
        if node_id in wanted:
            found[node_id] = (node, path)
        children = first_success(lambda: node.getChildren(), default=[]) or []
        entries = []
        occurrences = {}
        for child in children:
            name = str(child.getName()).replace("%", "%25").replace("/", "%2F")
            name = name.replace("[", "%5B").replace("]", "%5D")
            occurrences[name] = occurrences.get(name, 0) + 1
            # Native IDs can change across headless launches; paths use sibling order.
            entries.append((child, "%s/%s[%s]" % (path, name, occurrences[name])))
        stack.extend(reversed(entries))
    missing = wanted.difference(found)
    if missing:
        raise RuntimeError("Scene inspection could not resolve object IDs: %s" % sorted(missing))
    return [found[node_id] for node_id in raw]


def describe_object(obj):
    return {
        "name": first_success(lambda: obj.getName(), lambda: obj.name(), lambda: obj.name, default=repr(obj)),
        "path": first_success(lambda: obj.getPath(), lambda: obj.path(), lambda: obj.path, default=None),
        "type": first_success(lambda: obj.getKind(), lambda: obj.getType(), lambda: obj.type(), lambda: obj.type, default=type(obj).__name__),
        "material": serialize_value(
            first_success(lambda: obj.getMaterial(), lambda: obj.material(), lambda: obj.material, default=None)
        ),
        "children": len(first_success(lambda: obj.getChildren(), lambda: obj.children(), lambda: obj.children, default=[])),
    }


def find_object(name, path):
    matches = []
    for obj, object_path in scene_objects():
        if (path and object_path == path) or (not path and name and describe_object(obj)["name"] == name):
            matches.append(obj)
    if len(matches) > 1:
        raise RuntimeError("Ambiguous object name. Inspect the scene and provide a unique objectPath.")
    return matches[0] if matches else None


def resolve_material(material_name, material_path, warnings):
    if material_path:
        if not os.path.isfile(material_path):
            raise RuntimeError("Material file not found: %s" % material_path)
        loaded = call_non_false_variants(
            "load material file",
            lambda: lux.loadMaterials(file=material_path),
            lambda: lux.loadMaterials(material_path),
            lambda: lux.loadMaterial(material_path),
        )
        names = material_names(loaded)
        if not names:
            raise RuntimeError("Material file did not return any loaded material names: %s" % material_path)
        if len(names) != 1:
            raise RuntimeError(
                "Material file contains multiple materials; select a single-material file: %s"
                % ", ".join(names)
            )
        return names[0]
    if material_name:
        checked = False
        errors = []
        for getter in ("getSceneMaterials", "getLibraryMaterials"):
            callback = getattr(lux, getter, None)
            if not callable(callback):
                continue
            try:
                names = material_names(callback())
                checked = True
                if material_name in names:
                    return material_name
            except Exception as exc:
                errors.append(str(exc))
        if errors:
            raise RuntimeError("Material lookup failed: %s" % " | ".join(errors))
        if not checked:
            raise RuntimeError("Material lookup is unsupported: cannot verify scene or library names")
        raise RuntimeError("Material not found in the scene or KeyShot library: %s" % material_name)
    raise RuntimeError("materialName or materialPath is required")


def material_names(value):
    if isinstance(value, str):
        return [value] if value else []
    if not isinstance(value, (list, tuple, set)):
        return []
    names = []
    for item in value:
        if isinstance(item, str) and item and item not in names:
            names.append(item)
    return names


def read_object_material(target, target_id, required=True):
    value = first_non_none(
        lambda: target.getMaterial(),
        lambda: lux.getObjectMaterial(obj=target_id),
        default=None,
    )
    if not isinstance(value, str) or not value:
        if not required:
            return None
        raise RuntimeError("Material assignment cannot be verified: object material name is unavailable")
    return value


def material_assignment_matches(actual, requested):
    if actual == requested:
        return True
    # KeyShot creates a numbered duplicate when applying an unlinked material.
    return re.fullmatch(re.escape(requested) + r" #\d+", actual) is not None


def input_file_paths(value):
    if isinstance(value, list):
        return [item for entry in value for item in input_file_paths(entry)]
    if not isinstance(value, dict):
        return []
    paths = []
    for key, entry in value.items():
        if key in ("scenePath", "sourcePath", "modelPath", "baseScenePath", "materialPath", "environmentPath") and isinstance(entry, str):
            paths.append(entry)
        elif key == "_protectedInputPaths" and isinstance(entry, list):
            paths.extend(item for item in entry if isinstance(item, str))
        else:
            paths.extend(input_file_paths(entry))
    return paths


def same_file(first, second):
    if os.path.normcase(os.path.realpath(first)) == os.path.normcase(os.path.realpath(second)):
        return True
    try:
        return os.path.samefile(first, second)
    except FileNotFoundError:
        return False


def assert_output_file_safe(output_path, payload, field):
    defaults = payload.get("defaults") or {}
    root = defaults.get("outputDir")
    if root and defaults.get("allowExternalOutputs") is not True:
        root = os.path.normcase(os.path.realpath(root))
        resolved = os.path.normcase(os.path.realpath(output_path))
        try:
            inside = os.path.commonpath([root, resolved]) == root
        except ValueError:
            inside = False
        if not inside:
            raise RuntimeError("Output path must stay inside KEYSHOT_OUTPUT_DIR: %s" % output_path)
    for input_path in input_file_paths(payload):
        if same_file(output_path, input_path):
            raise RuntimeError("Output must not replace an input file: %s" % output_path)
    other_field = "outputScenePath" if field == "outputPath" else "outputPath"
    other_output = payload.get(other_field)
    if other_output and same_file(output_path, other_output):
        raise RuntimeError("Output paths must refer to different files: %s" % output_path)
    if os.path.isdir(output_path):
        raise RuntimeError("Output file path is a directory: %s" % output_path)
    if os.path.lexists(output_path) and not os.path.isfile(output_path):
        raise RuntimeError("Output file path must be a regular file: %s" % output_path)
    if os.path.lexists(output_path) and payload.get("overwrite") is not True:
        raise RuntimeError("Output already exists and overwrite is false: %s" % output_path)


def save_to(output_scene_path, payload=None):
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    assert_output_file_safe(output_scene_path, payload or {}, "outputScenePath")
    ensure_parent(output_scene_path)
    call_non_false_variants(
        "save scene",
        lambda: lux.saveScene(output_scene_path),
        lambda: lux.saveFile(output_scene_path),
        lambda: lux.save(output_scene_path),
    )


def call_variants(label, *callbacks):
    """Try each callback in order. The first one that does not raise wins, even
    if it returns None (KeyShot setters typically return nothing). Only if every
    callback raises do we report the combined errors."""
    errors = []
    for callback in callbacks:
        try:
            return callback()
        except Exception as exc:
            errors.append(str(exc))
    raise RuntimeError("%s is unsupported or failed: %s" % (label, " | ".join(errors)))


def call_non_false_variants(label, *callbacks):
    errors = []
    for callback in callbacks:
        try:
            value = callback()
            if value is not False:
                return value
            errors.append("returned false")
        except Exception as exc:
            errors.append(str(exc))
    raise RuntimeError("%s is unsupported or failed: %s" % (label, " | ".join(errors)))


def first_success(*callbacks, default=None):
    for callback in callbacks:
        try:
            return callback()
        except Exception:
            pass
    return default


def first_non_none(*callbacks, default=None):
    for callback in callbacks:
        try:
            value = callback()
            if value is not None:
                return value
        except Exception:
            pass
    return default


def first_camera_object(*callbacks):
    for callback in callbacks:
        try:
            value = callback()
            if is_camera_object(value):
                return value
        except Exception:
            pass
    return None


def is_camera_object(value):
    if value is None or value is False or value is True:
        return False
    return any(hasattr(value, method) for method in ("setPosition", "setLookAt", "setUp"))


def build_render_options(samples, max_time, alpha=None):
    if samples is None and max_time is None and alpha is None:
        return None

    get_options = getattr(lux, "getRenderOptions", None)
    if get_options is None:
        raise RuntimeError("KeyShot lux.getRenderOptions is not available for advanced render settings.")

    options = get_options()
    if options is None:
        raise RuntimeError("KeyShot returned no RenderOptions object for advanced render settings.")

    if samples is not None:
        call_variants(
            "set render samples",
            lambda: options.setMaxSamplesRendering(samples),
            lambda: options.setAdvancedRendering(samples),
        )

    if max_time is not None:
        call_variants(
            "set render max time",
            lambda: options.setMaxTimeRendering(max_time),
        )

    if alpha is not None:
        call_non_false_variants("set render alpha channel", lambda: options.setOutputAlphaChannel(alpha))
        settings = first_success(lambda: options.getDict())
        if isinstance(settings, dict) and settings.get("output_alpha_channel", alpha) != alpha:
            raise RuntimeError("KeyShot did not apply the requested render alpha channel.")
    return options


def serialize_value(value):
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, (list, tuple)):
        return [serialize_value(item) for item in value]
    if isinstance(value, dict):
        return {str(key): serialize_value(item) for key, item in value.items()}

    data = {
        "repr": repr(value),
        "type": type(value).__name__,
    }
    for attr in ("getName", "getPath", "getType"):
        if hasattr(value, attr):
            data[attr[3:].lower()] = first_success(lambda attr=attr: getattr(value, attr)(), default=None)
    return data


def default_output_path(payload, stem, extension):
    output_dir = payload.get("defaults", {}).get("outputDir") or os.getcwd()
    return os.path.join(output_dir, "%s.%s" % (stem, extension))


def ensure_parent(file_path):
    parent = os.path.dirname(os.path.abspath(file_path))
    if parent:
        os.makedirs(parent, exist_ok=True)


def safe_filename(value):
    safe = "".join(ch if ch.isalnum() or ch in ("-", "_", ".") else "_" for ch in str(value))
    return safe.strip("._") or "camera"


def unsupported(message):
    return {"unsupported": True, "reason": message}


def write_result(result_path, ok, data, output_files, warnings, error):
    ensure_parent(result_path)
    with open(result_path, "w", encoding="utf-8") as handle:
        json.dump(
            {
                "ok": ok,
                "data": data,
                "outputFiles": output_files,
                "warnings": warnings,
                "keyshotStdoutTail": "",
                "error": error,
            },
            handle,
            ensure_ascii=False,
            indent=2,
            default=str,
        )




# --- v1.1 Non-GUI Operations ---

HEX_COLOR_RE = re.compile(r"^#([0-9a-fA-F]{6})$")


def srgb_channel_to_linear(channel):
    if channel <= 0.04045:
        return channel / 12.92
    return ((channel + 0.055) / 1.055) ** 2.4


def linear_to_byte(value):
    srgb = 12.92 * value if value <= 0.0031308 else 1.055 * value ** (1 / 2.4) - 0.055
    return round(255 * srgb)


def byte_background(environment):
    rgb = first_success(lambda: environment.getBackgroundColor())
    return isinstance(rgb, (tuple, list)) and len(rgb) == 3 and all(type(c) is int for c in rgb)


def read_background(environment):
    if byte_background(environment):
        return [round(srgb_channel_to_linear(c / 255), 6) for c in environment.getBackgroundColor()]
    return serialize_value(first_success(lambda: environment.getBackgroundColor(), lambda: lux.getBackgroundColor()))


def parse_color_value(value):
    if isinstance(value, str):
        match = HEX_COLOR_RE.match(value.strip())
        if not match:
            raise RuntimeError("Invalid hex color (expected #RRGGBB): %s" % value)
        hex_str = match.group(1)
        rgb = tuple(
            round(srgb_channel_to_linear(int(hex_str[i:i + 2], 16) / 255.0), 6)
            for i in (0, 2, 4)
        )
        return rgb
    if isinstance(value, (list, tuple)) and len(value) == 3:
        channels = tuple(float(c) for c in value)
        if not all(math.isfinite(c) and 0.0 <= c <= 1.0 for c in channels):
            raise RuntimeError("Linear RGB color channels must be between 0.0 and 1.0.")
        return channels
    raise RuntimeError("Color must be #RRGGBB hex string or linear [r, g, b] in 0..1.")


def normalize_parameter_value(value):
    if isinstance(value, str) and HEX_COLOR_RE.match(value.strip()):
        return parse_color_value(value)
    if isinstance(value, list):
        return tuple(value)
    return value


def list_environments():
    environments = [serialize_value(env) for env in safe_list_call("getEnvironments")]
    active = active_environment()
    active_info = None
    if active is not None:
        active_info = {
            "name": first_success(lambda: active.getName(), lambda: active.name(), lambda: active.name, default=None),
            "brightness": first_success(lambda: active.getBrightness(), lambda: lux.getEnvironmentBrightness(), default=None),
            "rotation": first_success(lambda: active.getRotation(), lambda: lux.getEnvironmentRotation(), default=None),
            "backgroundColor": read_background(active),
        }
    else:
        bg = first_success(lambda: lux.getBackgroundColor(), default=None)
        brightness = first_success(lambda: lux.getEnvironmentBrightness(), default=None)
        rotation = first_success(lambda: lux.getEnvironmentRotation(), default=None)
        if any(v is not None for v in (bg, brightness, rotation)):
            active_info = {
                "name": first_success(lambda: lux.getActiveEnvironmentName(), default=None),
                "brightness": brightness,
                "rotation": rotation,
                "backgroundColor": serialize_value(bg),
            }
    return {
        "environments": environments,
        "count": len(environments),
        "active": active_info,
    }


def set_visibility(payload, output_files, warnings, persist=True):
    targets = payload.get("targets")
    if not targets:
        targets = [{
            "objectName": payload.get("objectName"),
            "objectPath": payload.get("objectPath"),
            "visible": payload.get("visible"),
        }]

    updated = []
    for entry in targets:
        visible = entry.get("visible")
        if not isinstance(visible, bool):
            raise RuntimeError("Visibility target requires a boolean 'visible' field.")
        target = find_object(entry.get("objectName"), entry.get("objectPath"))
        if target is None:
            raise RuntimeError("Object not found. Provide a valid objectName or objectPath.")
        target_id = first_success(lambda target=target: target.getID(), default=None)
        if visible:
            call_non_false_variants(
                "show object",
                lambda target=target: target.show(),
                lambda target=target: target.setVisible(True),
                lambda target=target, target_id=target_id: lux.setObjectVisibility(
                    target_id if target_id is not None else target, True
                ),
            )
        else:
            call_non_false_variants(
                "hide object",
                lambda target=target: target.hide(),
                lambda target=target: target.setVisible(False),
                lambda target=target, target_id=target_id: lux.setObjectVisibility(
                    target_id if target_id is not None else target, False
                ),
            )
        if hasattr(target, "isHidden") and target.isHidden() == visible:
            raise RuntimeError("KeyShot did not apply the requested visibility.")
        updated.append({"object": describe_object(target), "visible": visible})

    if hasattr(lux, "sync"):
        lux.sync()

    data = {"updated": updated, "count": len(updated)}
    if persist:
        output_scene_path = payload.get("outputScenePath")
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        data["savedScene"] = output_scene_path
    return data


def list_materials(payload):
    scope = payload.get("scope") or ("all" if payload.get("scenePath") else "library")
    query = payload.get("query")
    query_lower = str(query).lower() if query else None
    limit = int(payload.get("limit") or 200)

    def filter_names(names):
        if query_lower:
            names = [n for n in names if query_lower in n.lower()]
        total = len(names)
        return names[:limit], total

    scene_mats = []
    scene_total = 0
    library_mats = []
    library_total = 0

    if scope in ("scene", "all"):
        if not payload.get("scenePath"):
            raise RuntimeError("scenePath is required to list scene materials.")
        raw_scene = material_names(call_non_false_variants("list scene materials", lambda: lux.getSceneMaterials()))
        scene_mats, scene_total = filter_names(raw_scene)

    if scope in ("library", "all"):
        raw_lib = material_names(call_non_false_variants("list library materials", lambda: lux.getLibraryMaterials()))
        library_mats, library_total = filter_names(raw_lib)

    return {
        "scope": scope,
        "query": query,
        "limit": limit,
        "sceneMaterials": scene_mats,
        "sceneCount": scene_total,
        "libraryMaterials": library_mats,
        "libraryCount": library_total,
    }


def resolve_scene_material_name(payload):
    mat_name = payload.get("materialName")
    if mat_name:
        return mat_name
    target = find_object(payload.get("objectName"), payload.get("objectPath"))
    if target is None:
        raise RuntimeError("Object not found. Provide a valid materialName, objectName, or objectPath.")
    target_id = first_success(lambda: target.getID(), default=None)
    return read_object_material(target, target_id, required=True)


def get_material_handle(material_name):
    return first_non_none(
        lambda: lux.getMaterialGraph(material_name),
        lambda: lux.getMaterial(material_name),
        lambda: lux.getShader(material_name),
        default=None,
    )


def surface_node(graph):
    # A material root owns the name. Its surface input points to the editable shader.
    root = graph.getRoot()
    edge = first_success(lambda: root.getInputEdge("surface"))
    shader = first_success(lambda: edge.getSourceNode()) if edge else None
    if shader is None:
        raise RuntimeError("Invalid material graph: no connected surface shader.")
    return shader


def describe_graph(graph, material_name):
    surface = surface_node(graph)
    nodes, connections = [], []
    for node in graph.getNodes():
        node_id = str(node.getID())
        params, inputs = {}, []
        for param in node.getParameters():
            name = param.getName()
            inputs.append(name)
            edge = first_success(lambda: node.getInputEdge(name))
            if edge:
                connections.append({"sourceNode": str(edge.getSourceNode().getID()),
                                    "targetNode": node_id, "targetInput": name})
            if not param.isPure():
                params[name] = serialize_value(param.getValue())
        nodes.append({"id": node_id, "name": node.getName(), "type": node.getType(),
                      "inputs": inputs, "parameters": params})
    surface_id = str(surface.getID())
    return {"materialName": material_name, "type": surface.getType(), "surfaceNode": surface_id,
            "parameters": next(n["parameters"] for n in nodes if n["id"] == surface_id),
            "nodes": nodes, "connections": connections}


def write_shader_parameter(node, name, value):
    param = first_success(lambda: node.getParameter(name))
    if param is None or param.isPure():
        raise RuntimeError("Cannot set material parameter '%s': not a writable value." % name)
    if first_success(lambda: node.getInputEdge(name)):
        raise RuntimeError("Cannot set material parameter '%s': disconnect its input first." % name)
    current = param.getValue()
    if isinstance(value, tuple) and len(value) == 3 and param.getType() == getattr(lux, "PARAMETER_TYPE_COLORALPHA", 14):
        value = value + (current[3],)
    if param.setValue(value) is False:
        raise RuntimeError("KeyShot rejected material parameter '%s'." % name)
    actual = param.getValue()
    if isinstance(value, (float, int, tuple)):
        expected = value if isinstance(value, tuple) else (value,)
        observed = actual if isinstance(actual, (tuple, list)) else (actual,)
        if len(expected) != len(observed) or not all(
            math.isclose(x, y, abs_tol=1e-6, rel_tol=1e-6) for x, y in zip(expected, observed)
        ):
            raise RuntimeError("KeyShot did not apply material parameter '%s' as requested." % name)
    return serialize_value(actual)


class SharedMaterialError(RuntimeError):
    def __init__(self, material_name, usage):
        self.details = {"materialName": material_name, "usage": usage}
        super().__init__(
            "Shared material '%s' is used by %d objects. Inspect usage before editing."
            % (material_name, usage["objectCount"])
        )


def material_usage(material_name):
    objects = []
    for node, path in scene_objects():
        node_id = first_success(lambda: node.getID())
        if read_object_material(node, node_id) == material_name:
            objects.append({"objectName": node.getName(), "objectPath": path})
    return {"shared": len(objects) > 1, "objectCount": len(objects), "objects": objects}


def check_material_scope(material_name, payload, warnings):
    usage = material_usage(material_name)
    if not usage["objectCount"]:
        raise RuntimeError("Cannot verify material usage for '%s'. Inspect the scene before editing." % material_name)
    if usage["shared"]:
        if payload.get("allowSharedMaterial") is not True:
            raise SharedMaterialError(material_name, usage)
        warnings.append("Editing shared material '%s' on %d objects. / 已确认修改共用此材质的全部对象。"
                        % (material_name, usage["objectCount"]))
    return usage


def get_material(payload, warnings=None):
    mat_name = resolve_scene_material_name(payload)
    scene_mats = material_names(first_success(lambda: lux.getSceneMaterials(), default=[]))
    if scene_mats and mat_name not in scene_mats:
        raise RuntimeError("Material not found in scene: %s" % mat_name)

    usage = material_usage(mat_name)
    if usage["shared"] and warnings is not None:
        warnings.append("Shared material on %d objects. / 多个对象共用此材质，请先确认修改范围。" % usage["objectCount"])
    handle = get_material_handle(mat_name)
    if callable(getattr(handle, "getRoot", None)):
        return dict(describe_graph(handle, mat_name), usage=usage)
    if handle is None and not callable(getattr(lux, "getMaterialParameters", None)):
        raise RuntimeError("Material inspection is unsupported: lux.getMaterial is not available.")

    mat_type = None
    parameters = {}
    nodes = []
    connections = []

    if handle is not None:
        mat_type = first_success(
            lambda: handle.getType(),
            lambda: handle.getKind(),
            lambda: handle.type,
            default=type(handle).__name__,
        )
        raw_params = first_non_none(
            lambda: handle.getParameters(),
            lambda: handle.getProperties(),
            default=None,
        )
        if isinstance(raw_params, dict):
            parameters = {str(k): serialize_value(v) for k, v in raw_params.items()}
        else:
            param_names = first_success(lambda: handle.getParameterNames(), default=[]) or []
            for pname in param_names:
                parameters[str(pname)] = serialize_value(
                    first_success(lambda pname=pname: handle.getParameter(pname), default=None)
                )
        graph = first_non_none(lambda: handle.getGraph(), lambda: lux.getMaterialGraph(mat_name), default=handle)
        raw_nodes = first_success(lambda: graph.getNodes(), default=[]) or []
        nodes = [serialize_value(node) for node in raw_nodes]
        raw_conns = first_success(lambda: graph.getConnections(), default=[]) or []
        connections = [serialize_value(conn) for conn in raw_conns]
    else:
        raw_params = first_non_none(lambda: lux.getMaterialParameters(mat_name), default={})
        if isinstance(raw_params, dict):
            parameters = {str(k): serialize_value(v) for k, v in raw_params.items()}

    return {
        "materialName": mat_name,
        "usage": usage,
        "type": mat_type,
        "parameters": parameters,
        "nodes": nodes,
        "connections": connections,
    }


def set_material_parameters(payload, output_files, warnings, persist=True):
    mat_name = resolve_scene_material_name(payload)
    parameters = payload.get("parameters") or {}
    if not isinstance(parameters, dict) or not parameters:
        raise RuntimeError("Material parameter update requires a non-empty parameters object.")

    scene_mats = material_names(first_success(lambda: lux.getSceneMaterials(), default=[]))
    if scene_mats and mat_name not in scene_mats:
        raise RuntimeError("Material not found in scene: %s" % mat_name)

    usage = check_material_scope(mat_name, payload, warnings)
    handle = get_material_handle(mat_name)
    surface = surface_node(handle) if callable(getattr(handle, "getRoot", None)) else None
    applied = {}
    for param_name, raw_value in parameters.items():
        value = normalize_parameter_value(raw_value)
        if surface is not None:
            applied[param_name] = write_shader_parameter(surface, param_name, value)
            continue
        if handle is not None:
            call_non_false_variants(
                "set material parameter '%s'" % param_name,
                lambda p=param_name, v=value: handle.setParameter(p, v),
                lambda p=param_name, v=value: handle.setProperty(p, v),
                lambda p=param_name, v=value: lux.setMaterialParameter(mat_name, p, v),
            )
        else:
            call_non_false_variants(
                "set material parameter '%s'" % param_name,
                lambda p=param_name, v=value: lux.setMaterialParameter(mat_name, p, v),
            )
        applied[param_name] = list(value) if isinstance(value, tuple) else value

    if hasattr(lux, "sync"):
        lux.sync()

    data = {
        "materialName": mat_name,
        "usage": usage,
        "appliedParameters": applied,
    }
    if persist:
        output_scene_path = payload.get("outputScenePath")
        if not output_scene_path:
            raise RuntimeError("outputScenePath is required")
        save_to(output_scene_path, payload)
        output_files.append(output_scene_path)
        data["savedScene"] = output_scene_path
    return data


def rename_material(payload, output_files, warnings):
    mat_name = payload.get("materialName")
    new_name = payload.get("newName")
    if not mat_name or not new_name:
        raise RuntimeError("materialName and newName are required.")

    scene_mats = material_names(first_success(lambda: lux.getSceneMaterials(), default=[]))
    if scene_mats and mat_name not in scene_mats:
        raise RuntimeError("Material not found in scene: %s" % mat_name)

    if new_name in scene_mats:
        raise RuntimeError("Material name already in use: %s" % new_name)
    usage = check_material_scope(mat_name, payload, warnings)
    handle = get_material_handle(mat_name)
    if callable(getattr(handle, "getRoot", None)):
        call_non_false_variants("rename material", lambda: handle.getRoot().setName(new_name))
        if handle.getMaterialName() != new_name:
            raise RuntimeError("KeyShot did not apply the requested material name.")
    elif handle is not None:
        call_non_false_variants(
            "rename material",
            lambda: lux.renameMaterial(mat_name, new_name),
            lambda: handle.setName(new_name),
            lambda: handle.rename(new_name),
        )
    else:
        call_non_false_variants(
            "rename material",
            lambda: lux.renameMaterial(mat_name, new_name),
        )

    if hasattr(lux, "sync"):
        lux.sync()

    output_scene_path = payload.get("outputScenePath")
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    return {
        "previousName": mat_name,
        "usage": usage,
        "newName": new_name,
        "savedScene": output_scene_path,
    }


def edit_material_graph(payload, output_files, warnings):
    mat_name = resolve_scene_material_name(payload)
    operations = payload.get("operations") or []
    if not operations:
        raise RuntimeError("Material graph edit requires at least one operation.")

    scene_mats = material_names(first_success(lambda: lux.getSceneMaterials(), default=[]))
    if scene_mats and mat_name not in scene_mats:
        raise RuntimeError("Material not found in scene: %s" % mat_name)

    usage = check_material_scope(mat_name, payload, warnings)
    handle = get_material_handle(mat_name)
    graph = first_non_none(
        lambda: lux.getMaterialGraph(mat_name),
        lambda: handle.getGraph() if handle is not None else None,
        default=handle,
    )
    if graph is None:
        raise RuntimeError("Material graph editing is unsupported: lux.getMaterialGraph is not available.")

    native = callable(getattr(graph, "newNode", None))
    aliases = {}
    results = []

    def resolve_node_ref(ref):
        if not native:
            return aliases.get(ref, ref)
        if ref == "surface":
            return surface_node(graph).getID()
        if ref == "root":
            return graph.getRoot().getID()
        node_id = aliases.get(ref, ref)
        if not str(node_id).isdigit() or not first_success(lambda: graph.getNodeFromID(int(node_id))):
            raise RuntimeError("Unknown material graph node: %s" % ref)
        return int(node_id)

    for idx, op in enumerate(operations):
        action = op.get("action")
        if action == "add_node":
            node_type = op.get("nodeType")
            alias = op.get("nodeId")
            if alias and (alias in aliases or alias in ("surface", "root") or alias.isdigit()):
                raise RuntimeError("Duplicate or reserved material graph node alias: %s" % alias)
            if native:
                token = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", node_type).upper().replace(" ", "_")
                token = re.sub(r"^(LUX_|SHADER_TYPE_)", "", token)
                kind = getattr(lux, "SHADER_TYPE_" + token, None)
                if kind is None:
                    raise RuntimeError("Unknown material graph node type: %s" % node_type)
                created = call_non_false_variants("material graph add_node", lambda: graph.newNode(kind))
            else:
                created = call_non_false_variants(
                    "material graph add_node",
                    lambda nt=node_type: graph.addNode(nt),
                    lambda nt=node_type: graph.createNode(nt),
                )
            created_id = first_success(
                lambda c=created: c.getID(),
                lambda c=created: c.id,
                default=created,
            )
            if alias:
                aliases[alias] = created_id
            node_params = op.get("parameters") or {}
            applied_params = {}
            for pname, raw_val in node_params.items():
                val = normalize_parameter_value(raw_val)
                if native:
                    applied_params[pname] = write_shader_parameter(created, pname, val)
                    continue
                call_non_false_variants(
                    "material graph node parameter '%s'" % pname,
                    lambda c=created, p=pname, v=val: c.setParameter(p, v),
                    lambda cid=created_id, p=pname, v=val: graph.setNodeParameter(cid, p, v),
                )
                applied_params[pname] = list(val) if isinstance(val, tuple) else val
            results.append({
                "index": idx,
                "action": action,
                "nodeType": node_type,
                "nodeId": str(created_id),
                "alias": alias,
                "parameters": applied_params,
            })
        elif action == "connect":
            src = resolve_node_ref(op.get("sourceNode"))
            src_out = op.get("sourceOutput")
            dst = resolve_node_ref(op.get("targetNode"))
            dst_in = op.get("targetInput")
            if native:
                if src_out is not None:
                    raise RuntimeError("Named source outputs are unsupported by this material graph API.")
                target = graph.getNodeFromID(dst)
                if first_success(lambda: target.getInputEdge(dst_in)):
                    raise RuntimeError("Material graph input already connected. Disconnect it first.")
                call_non_false_variants("material graph connect", lambda: graph.newEdge(src, dst, dst_in))
            elif src_out is not None:
                call_non_false_variants(
                    "material graph connect",
                    lambda s=src, so=src_out, d=dst, di=dst_in: graph.connect(s, so, d, di),
                    lambda s=src, so=src_out, d=dst, di=dst_in: graph.connectNodes(s, d, di, so),
                )
            else:
                call_non_false_variants(
                    "material graph connect",
                    lambda s=src, d=dst, di=dst_in: graph.connect(s, d, di),
                    lambda s=src, d=dst, di=dst_in: graph.connectNodes(s, d, di),
                )
            results.append({
                "index": idx,
                "action": action,
                "sourceNode": serialize_value(src),
                "sourceOutput": src_out,
                "targetNode": serialize_value(dst),
                "targetInput": dst_in,
            })
        elif action == "disconnect":
            dst = resolve_node_ref(op.get("targetNode"))
            dst_in = op.get("targetInput")
            if native:
                edge = call_non_false_variants(
                    "material graph disconnect", lambda: graph.getNodeFromID(dst).getInputEdge(dst_in)
                )
                call_non_false_variants("material graph disconnect", lambda: graph.removeEdge(edge))
            else:
                call_non_false_variants(
                    "material graph disconnect",
                    lambda d=dst, di=dst_in: graph.disconnect(d, di),
                    lambda d=dst, di=dst_in: graph.disconnectInput(d, di),
                )
            results.append({
                "index": idx,
                "action": action,
                "targetNode": serialize_value(dst),
                "targetInput": dst_in,
            })
        elif action == "remove_node":
            nid = resolve_node_ref(op.get("nodeId"))
            if native and nid in (graph.getRoot().getID(), first_success(lambda: surface_node(graph).getID())):
                raise RuntimeError("Cannot remove the root or active surface of a material graph.")
            if not native and nid in ("root", "surface"):
                raise RuntimeError("Cannot remove the root or active surface of a material graph.")
            call_non_false_variants(
                "material graph remove_node",
                lambda n=nid: graph.removeNode(n),
                lambda n=nid: graph.deleteNode(n),
            )
            results.append({
                "index": idx,
                "action": action,
                "nodeId": serialize_value(nid),
            })
        else:
            raise RuntimeError("Unsupported material graph action: %s" % action)

    if hasattr(lux, "sync"):
        lux.sync()

    # A temporary disconnect is valid while replacing the shader, but saving a
    # disconnected root makes KeyShot silently substitute a Wireframe shader.
    if native or callable(getattr(graph, "getRoot", None)):
        surface = surface_node(graph)
        if surface.getID() == graph.getRoot().getID() or not graph.getNodeFromID(surface.getID()):
            raise RuntimeError("Invalid material graph: reconnect the root surface before saving.")
    else:
        edges = first_success(lambda: graph.getConnections()) or []
        if not any(isinstance(e, (list, tuple)) and len(e) == 4
                   and e[2] == "root" and e[3] == "surface" and e[0] not in (None, "root") for e in edges):
            raise RuntimeError("Cannot verify material graph surface connection before saving.")

    output_scene_path = payload.get("outputScenePath")
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    return {
        "materialName": mat_name,
        "usage": usage,
        "operations": results,
        "savedScene": output_scene_path,
    }


def fit_camera(payload, output_files, warnings):
    camera_name = payload.get("cameraName")
    width = payload.get("width") or 1920
    height = payload.get("height") or 1080
    padding = payload.get("padding")
    if padding is None:
        padding = 0.1

    if camera_name:
        if camera_name not in camera_names():
            raise RuntimeError("Camera not found: %s" % camera_name)
        call_non_false_variants("activate camera", lambda: lux.setCamera(camera_name))

    required = (
        "getSceneTree", "getCameraPosition", "getCameraLookAt", "getCameraUp",
        "getCameraFieldOfView", "getCameraLens", "setCameraLookAt", "setCameraPosition",
    )
    if any(not callable(getattr(lux, name, None)) for name in required):
        raise RuntimeError("KeyShot API does not support automatic camera framing")
    lens = lux.getCameraLens()
    if lens.get("lens") != getattr(lux, "CAMERA_TYPE_PERSPECTIVE", None):
        raise RuntimeError("Automatic camera framing supports perspective cameras only")

    frame = product_camera_frame(
        lux.getSceneTree().getBoundingBox(world=True),
        lux.getCameraPosition(),
        lux.getCameraLookAt(),
        lux.getCameraUp(),
        lux.getCameraFieldOfView(),
        width,
        height,
        padding=padding,
    )
    call_non_false_variants("frame camera target", lambda: lux.setCameraLookAt(pt=frame["lookAt"]))
    call_non_false_variants("frame camera position", lambda: lux.setCameraPosition(pos=frame["position"]))
    if hasattr(lux, "saveCamera"):
        try:
            call_non_false_variants(
                "save framed camera",
                lambda: lux.saveCamera(),
                lambda: lux.saveCamera(camera_name) if camera_name else False,
            )
        except RuntimeError:
            warnings.append("Camera was framed, but this KeyShot version could not save the named view.")

    output_scene_path = payload.get("outputScenePath")
    if not output_scene_path:
        raise RuntimeError("outputScenePath is required")
    save_to(output_scene_path, payload)
    output_files.append(output_scene_path)
    return {
        "cameraName": camera_name,
        "frame": frame,
        "savedScene": output_scene_path,
    }


def unique_variant_output_path(output_dir, variant_name, camera_name, image_format, used_stems):
    v_stem = safe_filename(variant_name)
    base = "%s__%s" % (v_stem, safe_filename(camera_name)) if camera_name else v_stem
    stem = base
    suffix = 2
    while stem.lower() in used_stems:
        stem = "%s-%s" % (base, suffix)
        suffix += 1
    used_stems.add(stem.lower())
    return os.path.join(output_dir, "%s.%s" % (stem, image_format))


def render_variants(payload, output_files, warnings):
    scene_path = payload.get("scenePath")
    output_dir = payload.get("outputDir")
    variants = payload.get("variants") or []
    explicit_cameras = payload.get("cameras")
    render_all_cams = bool(payload.get("renderAllCameras", False))
    width = payload.get("width") or 1920
    height = payload.get("height") or 1080
    image_format = payload.get("format") or "png"
    continue_on_error = payload.get("continueOnError", True) is not False

    if not scene_path:
        raise RuntimeError("scenePath is required")
    if not output_dir:
        raise RuntimeError("outputDir is required")
    if not variants:
        raise RuntimeError("variants must contain at least one variant")

    # Plan once against the untouched scene so failed setup or reload cannot
    # shrink the matrix or change the filenames of later views.
    cameras = explicit_cameras or [None]
    if render_all_cams:
        cameras = [name for name in camera_names() if name.lower() != "last_active"]
        if not cameras:
            raise RuntimeError("No cameras were found in the scene.")
    os.makedirs(output_dir, exist_ok=True)
    results = []
    used_stems = set()
    stopped = False

    for v_index, variant in enumerate(variants):
        name = variant.get("name") or ("variant-%s" % (v_index + 1))
        views = [{
            "variant": name, "camera": cam, "ok": False, "error": None, "skipped": True,
            "outputPath": unique_variant_output_path(output_dir, name, cam, image_format, used_stems),
        } for cam in cameras]
        results.extend(views)
        if stopped:
            continue

        try:
            if variant.get("_setupError"):
                raise RuntimeError(variant["_setupError"])
            if v_index > 0:
                open_scene(scene_path, warnings)
            if variant.get("visibility"):
                set_visibility({"targets": variant["visibility"]}, output_files, warnings, persist=False)
            for assignment in variant.get("materialAssignments") or []:
                apply_material_current(assignment, warnings)
            for mat_edit in variant.get("materialParameters") or []:
                set_material_parameters(mat_edit, output_files, warnings, persist=False)
            if any(variant.get(k) is not None for k in (
                "environmentName", "environmentPath", "brightness", "rotation", "backgroundColor"
            )):
                set_environment(variant, output_files, warnings, persist=False)
        except Exception as exc:
            warnings.append("Variant '%s' setup failed: %s" % (name, exc))
            for view in views:
                view.update(skipped=False, error=str(exc))
                if isinstance(exc, SharedMaterialError):
                    view.update(exc.details)
            stopped = not continue_on_error
            continue

        for view in views:
            view["skipped"] = False
            try:
                # Retain the entire request so every variant's input files stay protected.
                render_payload = dict(payload, camera=view["camera"], outputPath=view["outputPath"],
                                      width=width, height=height, format=image_format,
                                      backgroundColor=variant.get("backgroundColor"))
                render(render_payload, output_files, warnings)
                view["ok"] = True
            except Exception as exc:
                view["error"] = str(exc)
                warnings.append("Variant '%s' (camera %s) failed: %s" % (name, view["camera"] or "active", exc))
                if not continue_on_error:
                    stopped = True
                    break

    succeeded = len([r for r in results if r["ok"]])
    failed = len([r for r in results if not r["ok"] and not r["skipped"]])
    skipped = len([r for r in results if r["skipped"]])
    return {
        "scenePath": scene_path,
        "outputDir": output_dir,
        "variantCount": len(variants),
        "total": len(results),
        "succeeded": succeeded,
        "failed": failed,
        "skipped": skipped,
        "continueOnError": continue_on_error,
        "results": results,
        "width": width,
        "height": height,
        "format": image_format,
    }


if __name__ == "__main__":
    main()
