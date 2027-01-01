<!-- 由 cli/tools/threeversions 从 assets/threejs-r160-selftest/vendor/three（three@0.160.1）生成，不要手改：在 cli 目录运行 go run ./tools/threeversions -->
# Three.js r160 API 索引

用了 Three.js 就要逐个文件核对：`check --json` 的 `three.files` 列出每个用到 Three.js 的文件和它用到的导出、扩展模块。打开每个文件，把每一处 Three.js 调用（`new` 的类、调用的方法、读写的属性、静态方法、常量）在这里找到：类的成员要沿 `extends` 往上找父类；这里找不到的，r160 里没有，要按 [threejs-adapt.md「换成 r160」](threejs-adapt.md#换成-r160) 换写法。能不能在互动内容里用，再看 [r160 白名单](threejs-r160.md)。

每个类列出：构造参数、方法、存取器（get/set）、属性、静态方法。`WebGLRenderer`、`OrbitControls` 这类在构造函数里用 `this.xxx = function` 定义的方法列在「属性」里，一样能调用。参数对象里的选项名（比如 `TextGeometry` 的 `height`）和参数含义以 r160 源码为准（参考工程的 `vendor/three/build/three.module.js`）。下划线开头的私有成员没列出，不要用。

## 核心（`three`）

- `AmbientLight` extends `Light`：构造 (color, intensity)；属性 isAmbientLight type
- `AnimationAction`：构造 (mixer, clip, localRoot = null, blendMode = clip.blendMode)；方法 crossFadeFrom crossFadeTo fadeIn fadeOut getClip getEffectiveTimeScale getEffectiveWeight getMixer getRoot halt isRunning isScheduled play reset setDuration setEffectiveTimeScale setEffectiveWeight setLoop startAt stop stopFading stopWarping syncWith warp；属性 blendMode clampWhenFinished enabled loop paused repetitions time timeScale weight zeroSlopeAtEnd zeroSlopeAtStart
- `AnimationClip`：构造 (name, duration = - 1, tracks, blendMode = NormalAnimationBlendMode)；方法 clone optimize resetDuration toJSON trim validate；属性 blendMode duration name tracks uuid；静态 CreateClipsFromMorphTargetSequences CreateFromMorphTargetSequence findByName parse parseAnimation toJSON
- `AnimationLoader` extends `Loader`：构造 (manager)；方法 load parse
- `AnimationMixer` extends `EventDispatcher`：构造 (root)；方法 clipAction existingAction getRoot setTime stopAllAction uncacheAction uncacheClip uncacheRoot update；属性 time timeScale
- `AnimationObjectGroup`：方法 add remove subscribe_ uncache unsubscribe_；属性 isAnimationObjectGroup nCachedObjects_ stats uuid
- `ArcCurve` extends `EllipseCurve`：构造 (aX, aY, aRadius, aStartAngle, aEndAngle, aClockwise)；属性 isArcCurve type
- `ArrayCamera` extends `PerspectiveCamera`：构造 (array = [])；属性 cameras isArrayCamera
- `ArrowHelper` extends `Object3D`：构造 (dir = new Vector3( 0, 0, 1 ), origin = new Vector3( 0, 0, 0 ), length = 1, color = 0xffff00, headLength = length * 0.2, headWidth = headLength * 0.2)；方法 copy dispose setColor setDirection setLength；属性 cone line type
- `Audio` extends `Object3D`：构造 (listener)；方法 connect disconnect getDetune getFilter getFilters getLoop getOutput getPlaybackRate getVolume onEnded pause play setBuffer setDetune setFilter setFilters setLoop setLoopEnd setLoopStart setMediaElementSource setMediaStreamSource setNodeSource setPlaybackRate setVolume stop；属性 autoplay buffer context detune duration filters gain hasPlaybackControl isPlaying listener loop loopEnd loopStart offset playbackRate source sourceType type
- `AudioAnalyser`：构造 (audio, fftSize = 2048)；方法 getAverageFrequency getFrequencyData；属性 analyser data
- `AudioContext`：静态 getContext setContext
- `AudioListener` extends `Object3D`：方法 getFilter getInput getMasterVolume removeFilter setFilter setMasterVolume updateMatrixWorld；属性 context filter gain timeDelta type
- `AudioLoader` extends `Loader`：构造 (manager)；方法 load
- `AxesHelper` extends `LineSegments`：构造 (size = 1)；方法 dispose setColors；属性 type
- `BatchedMesh` extends `Mesh`：构造 (maxGeometryCount, maxVertexCount, maxIndexCount = maxVertexCount * 2, material)；方法 addGeometry computeBoundingBox computeBoundingSphere copy deleteGeometry dispose getBoundingBoxAt getBoundingSphereAt getMatrixAt getVisibleAt onBeforeRender onBeforeShadow raycast setCustomSort setGeometryAt setMatrixAt setVisibleAt；存取器 maxGeometryCount；属性 boundingBox boundingSphere customSort isBatchedMesh perObjectFrustumCulled sortObjects
- `Bone` extends `Object3D`：属性 isBone type
- `BooleanKeyframeTrack` extends `KeyframeTrack`
- `Box2`：构造 (min = new Vector2( + Infinity, + Infinity ), max = new Vector2( - Infinity, - Infinity ))；方法 clampPoint clone containsBox containsPoint copy distanceToPoint equals expandByPoint expandByScalar expandByVector getCenter getParameter getSize intersect intersectsBox isEmpty makeEmpty set setFromCenterAndSize setFromPoints translate union；属性 isBox2 max min
- `Box3`：构造 (min = new Vector3( + Infinity, + Infinity, + Infinity ), max = new Vector3( - Infinity, - Infinity, - Infinity ))；方法 applyMatrix4 clampPoint clone containsBox containsPoint copy distanceToPoint equals expandByObject expandByPoint expandByScalar expandByVector getBoundingSphere getCenter getParameter getSize intersect intersectsBox intersectsPlane intersectsSphere intersectsTriangle isEmpty makeEmpty set setFromArray setFromBufferAttribute setFromCenterAndSize setFromObject setFromPoints translate union；属性 isBox3 max min
- `Box3Helper` extends `LineSegments`：构造 (box, color = 0xffff00)；方法 dispose updateMatrixWorld；属性 box type
- `BoxGeometry` extends `BufferGeometry`：构造 (width = 1, height = 1, depth = 1, widthSegments = 1, heightSegments = 1, depthSegments = 1)；方法 copy；属性 parameters type；静态 fromJSON
- `BoxHelper` extends `LineSegments`：构造 (object, color = 0xffff00)；方法 copy dispose setFromObject update；属性 matrixAutoUpdate object type
- `BufferAttribute`：构造 (array, itemSize, normalized = false)；方法 addUpdateRange applyMatrix3 applyMatrix4 applyNormalMatrix clearUpdateRanges clone copy copyArray copyAt getComponent getW getX getY getZ onUpload set setComponent setUsage setW setX setXY setXYZ setXYZW setY setZ toJSON transformDirection；存取器 needsUpdate updateRange；属性 array count gpuType isBufferAttribute itemSize name normalized updateRanges usage version
- `BufferGeometry` extends `EventDispatcher`：方法 addGroup applyMatrix4 applyQuaternion center clearGroups clone computeBoundingBox computeBoundingSphere computeTangents computeVertexNormals copy deleteAttribute dispose getAttribute getIndex hasAttribute lookAt normalizeNormals rotateX rotateY rotateZ scale setAttribute setDrawRange setFromPoints setIndex toJSON toNonIndexed translate；属性 attributes boundingBox boundingSphere drawRange groups index isBufferGeometry morphAttributes morphTargetsRelative name type userData uuid
- `BufferGeometryLoader` extends `Loader`：构造 (manager)；方法 load parse
- `Camera` extends `Object3D`：方法 clone copy getWorldDirection updateMatrixWorld updateWorldMatrix；属性 coordinateSystem isCamera matrixWorldInverse projectionMatrix projectionMatrixInverse type
- `CameraHelper` extends `LineSegments`：构造 (camera)；方法 dispose setColors update；属性 camera matrix matrixAutoUpdate pointMap type
- `CanvasTexture` extends `Texture`：构造 (canvas, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy)；属性 isCanvasTexture needsUpdate
- `CapsuleGeometry` extends `LatheGeometry`：构造 (radius = 1, length = 1, capSegments = 4, radialSegments = 8)；属性 parameters type；静态 fromJSON
- `CatmullRomCurve3` extends `Curve`：构造 (points = [], closed = false, curveType = 'centripetal', tension = 0.5)；方法 copy fromJSON getPoint toJSON；属性 closed curveType isCatmullRomCurve3 points tension type
- `CircleGeometry` extends `BufferGeometry`：构造 (radius = 1, segments = 32, thetaStart = 0, thetaLength = Math.PI * 2)；方法 copy；属性 parameters type；静态 fromJSON
- `Clock`：构造 (autoStart = true)；方法 getDelta getElapsedTime start stop；属性 autoStart elapsedTime oldTime running startTime
- `Color`：构造 (r, g, b)；方法 add addColors addScalar applyMatrix3 clone convertLinearToSRGB convertSRGBToLinear copy copyLinearToSRGB copySRGBToLinear equals fromArray fromBufferAttribute getHSL getHex getHexString getRGB getStyle lerp lerpColors lerpHSL multiply multiplyScalar offsetHSL set setColorName setFromVector3 setHSL setHex setRGB setScalar setStyle sub toArray toJSON；属性 b g isColor r
- `ColorKeyframeTrack` extends `KeyframeTrack`
- `CompressedArrayTexture` extends `CompressedTexture`：构造 (mipmaps, width, height, depth, format, type)；属性 isCompressedArrayTexture wrapR
- `CompressedCubeTexture` extends `CompressedTexture`：构造 (images, format, type)；属性 image isCompressedCubeTexture isCubeTexture
- `CompressedTexture` extends `Texture`：构造 (mipmaps, width, height, format, type, mapping, wrapS, wrapT, magFilter, minFilter, anisotropy, colorSpace)；属性 flipY generateMipmaps image isCompressedTexture mipmaps
- `CompressedTextureLoader` extends `Loader`：构造 (manager)；方法 load
- `ConeGeometry` extends `CylinderGeometry`：构造 (radius = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2)；属性 parameters type；静态 fromJSON
- `CubeCamera` extends `Object3D`：构造 (near, far, renderTarget)；方法 update updateCoordinateSystem；属性 activeMipmapLevel coordinateSystem renderTarget type
- `CubeTexture` extends `Texture`：构造 (images, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace)；存取器 images；属性 flipY isCubeTexture
- `CubeTextureLoader` extends `Loader`：构造 (manager)；方法 load
- `CubicBezierCurve` extends `Curve`：构造 (v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2(), v3 = new Vector2())；方法 copy fromJSON getPoint toJSON；属性 isCubicBezierCurve type v0 v1 v2 v3
- `CubicBezierCurve3` extends `Curve`：构造 (v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3())；方法 copy fromJSON getPoint toJSON；属性 isCubicBezierCurve3 type v0 v1 v2 v3
- `CubicInterpolant` extends `Interpolant`：构造 (parameterPositions, sampleValues, sampleSize, resultBuffer)；方法 interpolate_ intervalChanged_；属性 DefaultSettings_
- `Curve`：方法 clone computeFrenetFrames copy fromJSON getLength getLengths getPoint getPointAt getPoints getSpacedPoints getTangent getTangentAt getUtoTmapping toJSON updateArcLengths；属性 arcLengthDivisions type
- `CurvePath` extends `Curve`：方法 add closePath copy fromJSON getCurveLengths getLength getPoint getPoints getSpacedPoints toJSON updateArcLengths；属性 autoClose curves type
- `CylinderGeometry` extends `BufferGeometry`：构造 (radiusTop = 1, radiusBottom = 1, height = 1, radialSegments = 32, heightSegments = 1, openEnded = false, thetaStart = 0, thetaLength = Math.PI * 2)；方法 copy；属性 parameters type；静态 fromJSON
- `Cylindrical`：构造 (radius = 1, theta = 0, y = 0)；方法 clone copy set setFromCartesianCoords setFromVector3；属性 radius theta y
- `Data3DTexture` extends `Texture`：构造 (data = null, width = 1, height = 1, depth = 1)；属性 flipY generateMipmaps image isData3DTexture magFilter minFilter unpackAlignment wrapR
- `DataArrayTexture` extends `Texture`：构造 (data = null, width = 1, height = 1, depth = 1)；属性 flipY generateMipmaps image isDataArrayTexture magFilter minFilter unpackAlignment wrapR
- `DataTexture` extends `Texture`：构造 (data = null, width = 1, height = 1, format, type, mapping, wrapS, wrapT, magFilter = NearestFilter, minFilter = NearestFilter, anisotropy, colorSpace)；属性 flipY generateMipmaps image isDataTexture unpackAlignment
- `DataTextureLoader` extends `Loader`：构造 (manager)；方法 load
- `DepthTexture` extends `Texture`：构造 (width, height, type, mapping, wrapS, wrapT, magFilter, minFilter, anisotropy, format)；方法 copy toJSON；属性 compareFunction flipY generateMipmaps image isDepthTexture magFilter minFilter
- `DirectionalLight` extends `Light`：构造 (color, intensity)；方法 copy dispose；属性 isDirectionalLight shadow target type
- `DirectionalLightHelper` extends `Object3D`：构造 (light, size, color)；方法 dispose update；属性 color light lightPlane matrix matrixAutoUpdate targetLine type
- `DiscreteInterpolant` extends `Interpolant`：构造 (parameterPositions, sampleValues, sampleSize, resultBuffer)；方法 interpolate_
- `DodecahedronGeometry` extends `PolyhedronGeometry`：构造 (radius = 1, detail = 0)；属性 parameters type；静态 fromJSON
- `EdgesGeometry` extends `BufferGeometry`：构造 (geometry = null, thresholdAngle = 1)；方法 copy；属性 parameters type
- `EllipseCurve` extends `Curve`：构造 (aX = 0, aY = 0, xRadius = 1, yRadius = 1, aStartAngle = 0, aEndAngle = Math.PI * 2, aClockwise = false, aRotation = 0)；方法 copy fromJSON getPoint toJSON；属性 aClockwise aEndAngle aRotation aStartAngle aX aY isEllipseCurve type xRadius yRadius
- `Euler`：构造 (x = 0, y = 0, z = 0, order = Euler.DEFAULT_ORDER)；方法 clone copy equals fromArray reorder set setFromQuaternion setFromRotationMatrix setFromVector3 toArray；存取器 order x y z；属性 isEuler
- `EventDispatcher`：方法 addEventListener dispatchEvent hasEventListener removeEventListener
- `ExtrudeGeometry` extends `BufferGeometry`：构造 (shapes = new Shape( [ new Vector2( 0.5, 0.5 ), new Vector2( - 0.5, 0.5 ), new Vector2( - 0.5, - 0.5 ), new Vector2( 0.5, - 0.5 ) ] ), options = {})；方法 copy toJSON；属性 parameters type；静态 fromJSON
- `FileLoader` extends `Loader`：构造 (manager)；方法 load setMimeType setResponseType
- `Float16BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)；方法 getW getX getY getZ setW setX setXY setXYZ setXYZW setY setZ；属性 isFloat16BufferAttribute
- `Float32BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Float64BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Fog`：构造 (color, near = 1, far = 1000)；方法 clone toJSON；属性 color far isFog name near
- `FogExp2`：构造 (color, density = 0.00025)；方法 clone toJSON；属性 color density isFogExp2 name
- `FramebufferTexture` extends `Texture`：构造 (width, height)；属性 generateMipmaps isFramebufferTexture magFilter minFilter needsUpdate
- `Frustum`：构造 (p0 = new Plane(), p1 = new Plane(), p2 = new Plane(), p3 = new Plane(), p4 = new Plane(), p5 = new Plane())；方法 clone containsPoint copy intersectsBox intersectsObject intersectsSphere intersectsSprite set setFromProjectionMatrix；属性 planes
- `GLBufferAttribute`：构造 (buffer, type, itemSize, elementSize, count)；方法 setBuffer setCount setItemSize setType；存取器 needsUpdate；属性 buffer count elementSize isGLBufferAttribute itemSize name type version
- `GridHelper` extends `LineSegments`：构造 (size = 10, divisions = 10, color1 = 0x444444, color2 = 0x888888)；方法 dispose；属性 type
- `Group` extends `Object3D`：属性 isGroup type
- `HemisphereLight` extends `Light`：构造 (skyColor, groundColor, intensity)；方法 copy；属性 groundColor isHemisphereLight type
- `HemisphereLightHelper` extends `Object3D`：构造 (light, size, color)；方法 dispose update；属性 color light material matrix matrixAutoUpdate type
- `IcosahedronGeometry` extends `PolyhedronGeometry`：构造 (radius = 1, detail = 0)；属性 parameters type；静态 fromJSON
- `ImageBitmapLoader` extends `Loader`：构造 (manager)；方法 load setOptions；属性 isImageBitmapLoader options
- `ImageLoader` extends `Loader`：构造 (manager)；方法 load
- `ImageUtils`：静态 getDataURL sRGBToLinear
- `InstancedBufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized, meshPerAttribute = 1)；方法 copy toJSON；属性 isInstancedBufferAttribute meshPerAttribute
- `InstancedBufferGeometry` extends `BufferGeometry`：方法 copy toJSON；属性 instanceCount isInstancedBufferGeometry type
- `InstancedInterleavedBuffer` extends `InterleavedBuffer`：构造 (array, stride, meshPerAttribute = 1)；方法 clone copy toJSON；属性 isInstancedInterleavedBuffer meshPerAttribute
- `InstancedMesh` extends `Mesh`：构造 (geometry, material, count)；方法 computeBoundingBox computeBoundingSphere copy dispose getColorAt getMatrixAt raycast setColorAt setMatrixAt updateMorphTargets；属性 boundingBox boundingSphere count instanceColor instanceMatrix isInstancedMesh
- `Int16BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Int32BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Int8BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `InterleavedBuffer`：构造 (array, stride)；方法 addUpdateRange clearUpdateRanges clone copy copyAt onUpload set setUsage toJSON；存取器 needsUpdate updateRange；属性 array count isInterleavedBuffer stride updateRanges usage uuid version
- `InterleavedBufferAttribute`：构造 (interleavedBuffer, itemSize, offset, normalized = false)；方法 applyMatrix4 applyNormalMatrix clone getW getX getY getZ setW setX setXY setXYZ setXYZW setY setZ toJSON transformDirection；存取器 array count needsUpdate；属性 data isInterleavedBufferAttribute itemSize name normalized offset
- `Interpolant`：构造 (parameterPositions, sampleValues, sampleSize, resultBuffer)；方法 copySampleValue_ evaluate getSettings_ interpolate_ intervalChanged_；属性 DefaultSettings_ parameterPositions resultBuffer sampleValues settings valueSize
- `KeyframeTrack`：构造 (name, times, values, interpolation)；方法 InterpolantFactoryMethodDiscrete InterpolantFactoryMethodLinear InterpolantFactoryMethodSmooth clone getInterpolation getValueSize optimize scale setInterpolation shift trim validate；属性 name times values；静态 toJSON
- `LOD` extends `Object3D`：方法 addLevel copy getCurrentLevel getObjectForDistance raycast toJSON update；属性 autoUpdate type
- `LatheGeometry` extends `BufferGeometry`：构造 (points = [ new Vector2( 0, - 0.5 ), new Vector2( 0.5, 0 ), new Vector2( 0, 0.5 ) ], segments = 12, phiStart = 0, phiLength = Math.PI * 2)；方法 copy；属性 parameters type；静态 fromJSON
- `Layers`：方法 disable disableAll enable enableAll isEnabled set test toggle；属性 mask
- `Light` extends `Object3D`：构造 (color, intensity = 1)；方法 copy dispose toJSON；属性 color intensity isLight type
- `LightProbe` extends `Light`：构造 (sh = new SphericalHarmonics3(), intensity = 1)；方法 copy fromJSON toJSON；属性 isLightProbe sh
- `Line` extends `Object3D`：构造 (geometry = new BufferGeometry(), material = new LineBasicMaterial())；方法 computeLineDistances copy raycast updateMorphTargets；属性 geometry isLine material type
- `Line3`：构造 (start = new Vector3(), end = new Vector3())；方法 applyMatrix4 at clone closestPointToPoint closestPointToPointParameter copy delta distance distanceSq equals getCenter set；属性 end start
- `LineBasicMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 color fog isLineBasicMaterial linecap linejoin linewidth map type
- `LineCurve` extends `Curve`：构造 (v1 = new Vector2(), v2 = new Vector2())；方法 copy fromJSON getPoint getPointAt getTangent getTangentAt toJSON；属性 isLineCurve type v1 v2
- `LineCurve3` extends `Curve`：构造 (v1 = new Vector3(), v2 = new Vector3())；方法 copy fromJSON getPoint getPointAt getTangent getTangentAt toJSON；属性 isLineCurve3 type v1 v2
- `LineDashedMaterial` extends `LineBasicMaterial`：构造 (parameters)；方法 copy；属性 dashSize gapSize isLineDashedMaterial scale type
- `LineLoop` extends `Line`：构造 (geometry, material)；属性 isLineLoop type
- `LineSegments` extends `Line`：构造 (geometry, material)；方法 computeLineDistances；属性 isLineSegments type
- `LinearInterpolant` extends `Interpolant`：构造 (parameterPositions, sampleValues, sampleSize, resultBuffer)；方法 interpolate_
- `Loader`：构造 (manager)；方法 loadAsync setCrossOrigin setPath setRequestHeader setResourcePath setWithCredentials；属性 crossOrigin manager path requestHeader resourcePath withCredentials
- `LoaderUtils`：静态 decodeText extractUrlBase resolveURL
- `LoadingManager`：构造 (onLoad, onProgress, onError)；属性 addHandler getHandler itemEnd itemError itemStart onError onLoad onProgress onStart removeHandler resolveURL setURLModifier
- `Material` extends `EventDispatcher`：方法 clone copy customProgramCacheKey dispose setValues toJSON；存取器 alphaTest needsUpdate；属性 alphaHash alphaToCoverage blendAlpha blendColor blendDst blendDstAlpha blendEquation blendEquationAlpha blendSrc blendSrcAlpha blending clipIntersection clipShadows clippingPlanes colorWrite depthFunc depthTest depthWrite dithering forceSinglePass isMaterial name opacity polygonOffset polygonOffsetFactor polygonOffsetUnits precision premultipliedAlpha shadowSide side stencilFail stencilFunc stencilFuncMask stencilRef stencilWrite stencilWriteMask stencilZFail stencilZPass toneMapped transparent type userData uuid version vertexColors visible
- `MaterialLoader` extends `Loader`：构造 (manager)；方法 load parse setTextures；属性 textures；静态 createMaterialFromType
- `Matrix3`：构造 (n11, n12, n13, n21, n22, n23, n31, n32, n33)；方法 clone copy determinant equals extractBasis fromArray getNormalMatrix identity invert makeRotation makeScale makeTranslation multiply multiplyMatrices multiplyScalar premultiply rotate scale set setFromMatrix4 setUvTransform toArray translate transpose transposeIntoArray；属性 elements
- `Matrix4`：构造 (n11, n12, n13, n14, n21, n22, n23, n24, n31, n32, n33, n34, n41, n42, n43, n44)；方法 clone compose copy copyPosition decompose determinant equals extractBasis extractRotation fromArray getMaxScaleOnAxis identity invert lookAt makeBasis makeOrthographic makePerspective makeRotationAxis makeRotationFromEuler makeRotationFromQuaternion makeRotationX makeRotationY makeRotationZ makeScale makeShear makeTranslation multiply multiplyMatrices multiplyScalar premultiply scale set setFromMatrix3 setPosition toArray transpose；属性 elements
- `Mesh` extends `Object3D`：构造 (geometry = new BufferGeometry(), material = new MeshBasicMaterial())；方法 copy getVertexPosition raycast updateMorphTargets；属性 geometry isMesh material type
- `MeshBasicMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap aoMap aoMapIntensity color combine envMap fog isMeshBasicMaterial lightMap lightMapIntensity map reflectivity refractionRatio specularMap type wireframe wireframeLinecap wireframeLinejoin wireframeLinewidth
- `MeshDepthMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap depthPacking displacementBias displacementMap displacementScale isMeshDepthMaterial map type wireframe wireframeLinewidth
- `MeshDistanceMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap displacementBias displacementMap displacementScale isMeshDistanceMaterial map type
- `MeshLambertMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap aoMap aoMapIntensity bumpMap bumpScale color combine displacementBias displacementMap displacementScale emissive emissiveIntensity emissiveMap envMap flatShading fog isMeshLambertMaterial lightMap lightMapIntensity map normalMap normalMapType normalScale reflectivity refractionRatio specularMap type wireframe wireframeLinecap wireframeLinejoin wireframeLinewidth
- `MeshMatcapMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap bumpMap bumpScale color defines displacementBias displacementMap displacementScale flatShading fog isMeshMatcapMaterial map matcap normalMap normalMapType normalScale type
- `MeshNormalMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 bumpMap bumpScale displacementBias displacementMap displacementScale flatShading isMeshNormalMaterial normalMap normalMapType normalScale type wireframe wireframeLinewidth
- `MeshPhongMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap aoMap aoMapIntensity bumpMap bumpScale color combine displacementBias displacementMap displacementScale emissive emissiveIntensity emissiveMap envMap flatShading fog isMeshPhongMaterial lightMap lightMapIntensity map normalMap normalMapType normalScale reflectivity refractionRatio shininess specular specularMap type wireframe wireframeLinecap wireframeLinejoin wireframeLinewidth
- `MeshPhysicalMaterial` extends `MeshStandardMaterial`：构造 (parameters)；方法 copy；存取器 anisotropy clearcoat iridescence sheen transmission；属性 anisotropyMap anisotropyRotation attenuationColor attenuationDistance clearcoatMap clearcoatNormalMap clearcoatNormalScale clearcoatRoughness clearcoatRoughnessMap defines ior iridescenceIOR iridescenceMap iridescenceThicknessMap iridescenceThicknessRange isMeshPhysicalMaterial sheenColor sheenColorMap sheenRoughness sheenRoughnessMap specularColor specularColorMap specularIntensity specularIntensityMap thickness thicknessMap transmissionMap type
- `MeshStandardMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap aoMap aoMapIntensity bumpMap bumpScale color defines displacementBias displacementMap displacementScale emissive emissiveIntensity emissiveMap envMap envMapIntensity flatShading fog isMeshStandardMaterial lightMap lightMapIntensity map metalness metalnessMap normalMap normalMapType normalScale roughness roughnessMap type wireframe wireframeLinecap wireframeLinejoin wireframeLinewidth
- `MeshToonMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap aoMap aoMapIntensity bumpMap bumpScale color defines displacementBias displacementMap displacementScale emissive emissiveIntensity emissiveMap fog gradientMap isMeshToonMaterial lightMap lightMapIntensity map normalMap normalMapType normalScale type wireframe wireframeLinecap wireframeLinejoin wireframeLinewidth
- `NumberKeyframeTrack` extends `KeyframeTrack`
- `Object3D` extends `EventDispatcher`：方法 add applyMatrix4 applyQuaternion attach clear clone copy getObjectById getObjectByName getObjectByProperty getObjectsByProperty getWorldDirection getWorldPosition getWorldQuaternion getWorldScale localToWorld lookAt remove removeFromParent rotateOnAxis rotateOnWorldAxis rotateX rotateY rotateZ setRotationFromAxisAngle setRotationFromEuler setRotationFromMatrix setRotationFromQuaternion toJSON translateOnAxis translateX translateY translateZ traverse traverseAncestors traverseVisible updateMatrix updateMatrixWorld updateWorldMatrix worldToLocal；属性 animations castShadow children frustumCulled isObject3D layers matrix matrixAutoUpdate matrixWorld matrixWorldAutoUpdate matrixWorldNeedsUpdate name parent receiveShadow renderOrder type up userData uuid visible
- `ObjectLoader` extends `Loader`：构造 (manager)；方法 bindSkeletons load loadAsync parse parseAnimations parseAsync parseGeometries parseImages parseImagesAsync parseMaterials parseObject parseShapes parseSkeletons parseTextures
- `OctahedronGeometry` extends `PolyhedronGeometry`：构造 (radius = 1, detail = 0)；属性 parameters type；静态 fromJSON
- `OrthographicCamera` extends `Camera`：构造 (left = - 1, right = 1, top = 1, bottom = - 1, near = 0.1, far = 2000)；方法 clearViewOffset copy setViewOffset toJSON updateProjectionMatrix；属性 bottom far isOrthographicCamera left near right top type view zoom
- `PMREMGenerator`：构造 (renderer)；方法 compileCubemapShader compileEquirectangularShader dispose fromCubemap fromEquirectangular fromScene
- `Path` extends `CurvePath`：构造 (points)；方法 absarc absellipse arc bezierCurveTo copy ellipse fromJSON lineTo moveTo quadraticCurveTo setFromPoints splineThru toJSON；属性 currentPoint type
- `PerspectiveCamera` extends `Camera`：构造 (fov = 50, aspect = 1, near = 0.1, far = 2000)；方法 clearViewOffset copy getEffectiveFOV getFilmHeight getFilmWidth getFocalLength setFocalLength setViewOffset toJSON updateProjectionMatrix；属性 aspect far filmGauge filmOffset focus fov isPerspectiveCamera near type view zoom
- `Plane`：构造 (normal = new Vector3( 1, 0, 0 ), constant = 0)；方法 applyMatrix4 clone coplanarPoint copy distanceToPoint distanceToSphere equals intersectLine intersectsBox intersectsLine intersectsSphere negate normalize projectPoint set setComponents setFromCoplanarPoints setFromNormalAndCoplanarPoint translate；属性 constant isPlane normal
- `PlaneGeometry` extends `BufferGeometry`：构造 (width = 1, height = 1, widthSegments = 1, heightSegments = 1)；方法 copy；属性 parameters type；静态 fromJSON
- `PlaneHelper` extends `Line`：构造 (plane, size = 1, hex = 0xffff00)；方法 dispose updateMatrixWorld；属性 plane size type
- `PointLight` extends `Light`：构造 (color, intensity, distance = 0, decay = 2)；方法 copy dispose；存取器 power；属性 decay distance isPointLight shadow type
- `PointLightHelper` extends `Mesh`：构造 (light, sphereSize, color)；方法 dispose update；属性 color light matrix matrixAutoUpdate type
- `Points` extends `Object3D`：构造 (geometry = new BufferGeometry(), material = new PointsMaterial())；方法 copy raycast updateMorphTargets；属性 geometry isPoints material type
- `PointsMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap color fog isPointsMaterial map size sizeAttenuation type
- `PolarGridHelper` extends `LineSegments`：构造 (radius = 10, sectors = 16, rings = 8, divisions = 64, color1 = 0x444444, color2 = 0x888888)；方法 dispose；属性 type
- `PolyhedronGeometry` extends `BufferGeometry`：构造 (vertices = [], indices = [], radius = 1, detail = 0)；方法 copy；属性 parameters type；静态 fromJSON
- `PositionalAudio` extends `Audio`：构造 (listener)；方法 connect disconnect getDistanceModel getMaxDistance getOutput getRefDistance getRolloffFactor setDirectionalCone setDistanceModel setMaxDistance setRefDistance setRolloffFactor updateMatrixWorld；属性 panner
- `PropertyBinding`：构造 (rootNode, path, parsedPath)；方法 bind unbind；属性 getValue node parsedPath path rootNode setValue；静态 create findNode parseTrackName sanitizeNodeName
- `PropertyMixer`：构造 (binding, typeName, valueSize)；方法 accumulate accumulateAdditive apply restoreOriginalState saveOriginalState；属性 binding cumulativeWeight cumulativeWeightAdditive referenceCount useCount valueSize
- `QuadraticBezierCurve` extends `Curve`：构造 (v0 = new Vector2(), v1 = new Vector2(), v2 = new Vector2())；方法 copy fromJSON getPoint toJSON；属性 isQuadraticBezierCurve type v0 v1 v2
- `QuadraticBezierCurve3` extends `Curve`：构造 (v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3())；方法 copy fromJSON getPoint toJSON；属性 isQuadraticBezierCurve3 type v0 v1 v2
- `Quaternion`：构造 (x = 0, y = 0, z = 0, w = 1)；方法 angleTo clone conjugate copy dot equals fromArray fromBufferAttribute identity invert length lengthSq multiply multiplyQuaternions normalize premultiply random rotateTowards set setFromAxisAngle setFromEuler setFromRotationMatrix setFromUnitVectors slerp slerpQuaternions toArray toJSON；存取器 w x y z；属性 isQuaternion；静态 multiplyQuaternionsFlat slerpFlat
- `QuaternionKeyframeTrack` extends `KeyframeTrack`：方法 InterpolantFactoryMethodLinear
- `QuaternionLinearInterpolant` extends `Interpolant`：构造 (parameterPositions, sampleValues, sampleSize, resultBuffer)；方法 interpolate_
- `RawShaderMaterial` extends `ShaderMaterial`：构造 (parameters)；属性 isRawShaderMaterial type
- `Ray`：构造 (origin = new Vector3(), direction = new Vector3( 0, 0, - 1 ))；方法 applyMatrix4 at clone closestPointToPoint copy distanceSqToPoint distanceSqToSegment distanceToPlane distanceToPoint equals intersectBox intersectPlane intersectSphere intersectTriangle intersectsBox intersectsPlane intersectsSphere lookAt recast set；属性 direction origin
- `Raycaster`：构造 (origin, direction, near = 0, far = Infinity)；方法 intersectObject intersectObjects set setFromCamera；属性 camera far layers near params ray
- `RectAreaLight` extends `Light`：构造 (color, intensity, width = 10, height = 10)；方法 copy toJSON；存取器 power；属性 height isRectAreaLight type width
- `RenderTarget` extends `EventDispatcher`：构造 (width = 1, height = 1, options = {})；方法 clone copy dispose setSize；属性 depth depthBuffer depthTexture height isRenderTarget samples scissor scissorTest stencilBuffer texture viewport width
- `RingGeometry` extends `BufferGeometry`：构造 (innerRadius = 0.5, outerRadius = 1, thetaSegments = 32, phiSegments = 1, thetaStart = 0, thetaLength = Math.PI * 2)；方法 copy；属性 parameters type；静态 fromJSON
- `Scene` extends `Object3D`：方法 copy toJSON；属性 background backgroundBlurriness backgroundIntensity environment fog isScene overrideMaterial type
- `ShaderMaterial` extends `Material`：构造 (parameters)；方法 copy toJSON；属性 clipping defaultAttributeValues defines extensions fog forceSinglePass fragmentShader glslVersion index0AttributeName isShaderMaterial lights linewidth type uniforms uniformsGroups uniformsNeedUpdate vertexShader wireframe wireframeLinewidth
- `ShadowMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 color fog isShadowMaterial transparent type
- `Shape` extends `Path`：构造 (points)；方法 copy extractPoints fromJSON getPointsHoles toJSON；属性 holes type uuid
- `ShapeGeometry` extends `BufferGeometry`：构造 (shapes = new Shape( [ new Vector2( 0, 0.5 ), new Vector2( - 0.5, - 0.5 ), new Vector2( 0.5, - 0.5 ) ] ), curveSegments = 12)；方法 copy toJSON；属性 parameters type；静态 fromJSON
- `ShapePath`：方法 bezierCurveTo lineTo moveTo quadraticCurveTo splineThru toShapes；属性 color currentPath subPaths type
- `ShapeUtils`：静态 area isClockWise triangulateShape
- `Skeleton`：构造 (bones = [], boneInverses = [])；方法 calculateInverses clone computeBoneTexture dispose fromJSON getBoneByName init pose toJSON update；属性 boneInverses boneMatrices boneTexture bones uuid
- `SkeletonHelper` extends `LineSegments`：构造 (object)；方法 dispose updateMatrixWorld；属性 bones isSkeletonHelper matrix matrixAutoUpdate root type
- `SkinnedMesh` extends `Mesh`：构造 (geometry, material)；方法 applyBoneTransform bind computeBoundingBox computeBoundingSphere copy getVertexPosition normalizeSkinWeights pose raycast updateMatrixWorld；属性 bindMatrix bindMatrixInverse bindMode boundingBox boundingSphere isSkinnedMesh type
- `Source`：构造 (data = null)；方法 toJSON；存取器 needsUpdate；属性 data isSource uuid version
- `Sphere`：构造 (center = new Vector3(), radius = - 1)；方法 applyMatrix4 clampPoint clone containsPoint copy distanceToPoint equals expandByPoint getBoundingBox intersectsBox intersectsPlane intersectsSphere isEmpty makeEmpty set setFromPoints translate union；属性 center isSphere radius
- `SphereGeometry` extends `BufferGeometry`：构造 (radius = 1, widthSegments = 32, heightSegments = 16, phiStart = 0, phiLength = Math.PI * 2, thetaStart = 0, thetaLength = Math.PI)；方法 copy；属性 parameters type；静态 fromJSON
- `Spherical`：构造 (radius = 1, phi = 0, theta = 0)；方法 clone copy makeSafe set setFromCartesianCoords setFromVector3；属性 phi radius theta
- `SphericalHarmonics3`：方法 add addScaledSH clone copy equals fromArray getAt getIrradianceAt lerp scale set toArray zero；属性 coefficients isSphericalHarmonics3；静态 getBasisAt
- `SplineCurve` extends `Curve`：构造 (points = [])；方法 copy fromJSON getPoint toJSON；属性 isSplineCurve points type
- `SpotLight` extends `Light`：构造 (color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2)；方法 copy dispose；存取器 power；属性 angle decay distance isSpotLight map penumbra shadow target type
- `SpotLightHelper` extends `Object3D`：构造 (light, color)；方法 dispose update；属性 color cone light matrix matrixAutoUpdate type
- `Sprite` extends `Object3D`：构造 (material = new SpriteMaterial())；方法 copy raycast；属性 center geometry isSprite material type
- `SpriteMaterial` extends `Material`：构造 (parameters)；方法 copy；属性 alphaMap color fog isSpriteMaterial map rotation sizeAttenuation transparent type
- `StereoCamera`：方法 update；属性 aspect cameraL cameraR eyeSep type
- `StringKeyframeTrack` extends `KeyframeTrack`
- `TetrahedronGeometry` extends `PolyhedronGeometry`：构造 (radius = 1, detail = 0)；属性 parameters type；静态 fromJSON
- `Texture` extends `EventDispatcher`：构造 (image = Texture.DEFAULT_IMAGE, mapping = Texture.DEFAULT_MAPPING, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping, magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType, anisotropy = Texture.DEFAULT_ANISOTROPY, colorSpace = NoColorSpace)；方法 clone copy dispose toJSON transformUv updateMatrix；存取器 image needsUpdate；属性 anisotropy center channel flipY format generateMipmaps internalFormat isRenderTargetTexture isTexture magFilter mapping matrix matrixAutoUpdate minFilter mipmaps name needsPMREMUpdate offset onUpdate premultiplyAlpha repeat rotation source type unpackAlignment userData uuid version wrapS wrapT
- `TextureLoader` extends `Loader`：构造 (manager)；方法 load
- `TorusGeometry` extends `BufferGeometry`：构造 (radius = 1, tube = 0.4, radialSegments = 12, tubularSegments = 48, arc = Math.PI * 2)；方法 copy；属性 parameters type；静态 fromJSON
- `TorusKnotGeometry` extends `BufferGeometry`：构造 (radius = 1, tube = 0.4, tubularSegments = 64, radialSegments = 8, p = 2, q = 3)；方法 copy；属性 parameters type；静态 fromJSON
- `Triangle`：构造 (a = new Vector3(), b = new Vector3(), c = new Vector3())；方法 clone closestPointToPoint containsPoint copy equals getArea getBarycoord getInterpolation getMidpoint getNormal getPlane intersectsBox isFrontFacing set setFromAttributeAndIndices setFromPointsAndIndices；属性 a b c；静态 containsPoint getBarycoord getInterpolation getNormal isFrontFacing
- `TubeGeometry` extends `BufferGeometry`：构造 (path = new QuadraticBezierCurve3( new Vector3( - 1, - 1, 0 ), new Vector3( - 1, 1, 0 ), new Vector3( 1, 1, 0 ) ), tubularSegments = 64, radius = 1, radialSegments = 8, closed = false)；方法 copy toJSON；属性 binormals normals parameters tangents type；静态 fromJSON
- `Uint16BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Uint32BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Uint8BufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Uint8ClampedBufferAttribute` extends `BufferAttribute`：构造 (array, itemSize, normalized)
- `Uniform`：构造 (value)；方法 clone；属性 value
- `UniformsGroup` extends `EventDispatcher`：方法 add clone copy dispose remove setName setUsage；属性 isUniformsGroup name uniforms usage
- `Vector2`：构造 (x = 0, y = 0)；方法 add addScalar addScaledVector addVectors angle angleTo applyMatrix3 ceil clamp clampLength clampScalar clone copy cross distanceTo distanceToSquared divide divideScalar dot equals floor fromArray fromBufferAttribute getComponent length lengthSq lerp lerpVectors manhattanDistanceTo manhattanLength max min multiply multiplyScalar negate normalize random rotateAround round roundToZero set setComponent setLength setScalar setX setY sub subScalar subVectors toArray；存取器 height width；属性 x y
- `Vector3`：构造 (x = 0, y = 0, z = 0)；方法 add addScalar addScaledVector addVectors angleTo applyAxisAngle applyEuler applyMatrix3 applyMatrix4 applyNormalMatrix applyQuaternion ceil clamp clampLength clampScalar clone copy cross crossVectors distanceTo distanceToSquared divide divideScalar dot equals floor fromArray fromBufferAttribute getComponent length lengthSq lerp lerpVectors manhattanDistanceTo manhattanLength max min multiply multiplyScalar multiplyVectors negate normalize project projectOnPlane projectOnVector random randomDirection reflect round roundToZero set setComponent setFromColor setFromCylindrical setFromCylindricalCoords setFromEuler setFromMatrix3Column setFromMatrixColumn setFromMatrixPosition setFromMatrixScale setFromSpherical setFromSphericalCoords setLength setScalar setX setY setZ sub subScalar subVectors toArray transformDirection unproject；属性 x y z
- `Vector4`：构造 (x = 0, y = 0, z = 0, w = 1)；方法 add addScalar addScaledVector addVectors applyMatrix4 ceil clamp clampLength clampScalar clone copy divideScalar dot equals floor fromArray fromBufferAttribute getComponent length lengthSq lerp lerpVectors manhattanLength max min multiply multiplyScalar negate normalize random round roundToZero set setAxisAngleFromQuaternion setAxisAngleFromRotationMatrix setComponent setLength setScalar setW setX setY setZ sub subScalar subVectors toArray；存取器 height width；属性 w x y z
- `VectorKeyframeTrack` extends `KeyframeTrack`
- `VideoTexture` extends `Texture`：构造 (video, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy)；方法 clone update；属性 generateMipmaps isVideoTexture magFilter minFilter
- `WebGL1Renderer` extends `WebGLRenderer`
- `WebGL3DRenderTarget` extends `WebGLRenderTarget`：构造 (width = 1, height = 1, depth = 1, options = {})；属性 depth isWebGL3DRenderTarget texture
- `WebGLArrayRenderTarget` extends `WebGLRenderTarget`：构造 (width = 1, height = 1, depth = 1, options = {})；属性 depth isWebGLArrayRenderTarget texture
- `WebGLCubeRenderTarget` extends `WebGLRenderTarget`：构造 (size = 1, options = {})；方法 clear fromEquirectangularTexture；属性 isWebGLCubeRenderTarget texture
- `WebGLMultipleRenderTargets` extends `WebGLRenderTarget`：构造 (width = 1, height = 1, count = 1, options = {})；方法 copy setSize；属性 isWebGLMultipleRenderTargets texture
- `WebGLRenderTarget` extends `RenderTarget`：构造 (width = 1, height = 1, options = {})；属性 isWebGLRenderTarget
- `WebGLRenderer`：构造 (parameters = {})；存取器 coordinateSystem outputColorSpace；属性 autoClear autoClearColor autoClearDepth autoClearStencil clear clearColor clearDepth clearStencil clippingPlanes compile compileAsync copyFramebufferToTexture copyTextureToTexture copyTextureToTexture3D debug dispose domElement forceContextLoss forceContextRestore getActiveCubeFace getActiveMipmapLevel getClearAlpha getClearColor getContext getContextAttributes getCurrentViewport getDrawingBufferSize getPixelRatio getRenderTarget getScissor getScissorTest getSize getViewport initTexture isWebGLRenderer localClippingEnabled readRenderTargetPixels render renderBufferDirect resetState setAnimationLoop setClearAlpha setClearColor setDrawingBufferSize setOpaqueSort setPixelRatio setRenderTarget setRenderTargetFramebuffer setRenderTargetTextures setScissor setScissorTest setSize setTransparentSort setViewport sortObjects toneMapping toneMappingExposure xr
- `WireframeGeometry` extends `BufferGeometry`：构造 (geometry = null)；方法 copy；属性 parameters type
- 函数：`WebGLUtils` `createCanvasElement`
- 常量和对象：`ACESFilmicToneMapping` `AddEquation` `AddOperation` `AdditiveAnimationBlendMode` `AdditiveBlending` `AgXToneMapping` `AlphaFormat` `AlwaysCompare` `AlwaysDepth` `AlwaysStencilFunc` `AnimationUtils` `AttachedBindMode` `BackSide` `BasicDepthPacking` `BasicShadowMap` `ByteType` `Cache` `CineonToneMapping` `ClampToEdgeWrapping` `ColorManagement` `ConstantAlphaFactor` `ConstantColorFactor` `CubeReflectionMapping` `CubeRefractionMapping` `CubeUVReflectionMapping` `CullFaceBack` `CullFaceFront` `CullFaceFrontBack` `CullFaceNone` `CustomBlending` `CustomToneMapping` `DataUtils` `DecrementStencilOp` `DecrementWrapStencilOp` `DefaultLoadingManager` `DepthFormat` `DepthStencilFormat` `DetachedBindMode` `DisplayP3ColorSpace` `DoubleSide` `DstAlphaFactor` `DstColorFactor` `DynamicCopyUsage` `DynamicDrawUsage` `DynamicReadUsage` `EqualCompare` `EqualDepth` `EqualStencilFunc` `EquirectangularReflectionMapping` `EquirectangularRefractionMapping` `FloatType` `FrontSide` `GLSL1` `GLSL3` `GreaterCompare` `GreaterDepth` `GreaterEqualCompare` `GreaterEqualDepth` `GreaterEqualStencilFunc` `GreaterStencilFunc` `HalfFloatType` `IncrementStencilOp` `IncrementWrapStencilOp` `IntType` `InterpolateDiscrete` `InterpolateLinear` `InterpolateSmooth` `InvertStencilOp` `KeepStencilOp` `LessCompare` `LessDepth` `LessEqualCompare` `LessEqualDepth` `LessEqualStencilFunc` `LessStencilFunc` `LinearDisplayP3ColorSpace` `LinearEncoding` `LinearFilter` `LinearMipMapLinearFilter` `LinearMipMapNearestFilter` `LinearMipmapLinearFilter` `LinearMipmapNearestFilter` `LinearSRGBColorSpace` `LinearToneMapping` `LinearTransfer` `LoopOnce` `LoopPingPong` `LoopRepeat` `LuminanceAlphaFormat` `LuminanceFormat` `MOUSE` `MathUtils` `MaxEquation` `MinEquation` `MirroredRepeatWrapping` `MixOperation` `MultiplyBlending` `MultiplyOperation` `NearestFilter` `NearestMipMapLinearFilter` `NearestMipMapNearestFilter` `NearestMipmapLinearFilter` `NearestMipmapNearestFilter` `NeverCompare` `NeverDepth` `NeverStencilFunc` `NoBlending` `NoColorSpace` `NoToneMapping` `NormalAnimationBlendMode` `NormalBlending` `NotEqualCompare` `NotEqualDepth` `NotEqualStencilFunc` `ObjectSpaceNormalMap` `OneFactor` `OneMinusConstantAlphaFactor` `OneMinusConstantColorFactor` `OneMinusDstAlphaFactor` `OneMinusDstColorFactor` `OneMinusSrcAlphaFactor` `OneMinusSrcColorFactor` `P3Primaries` `PCFShadowMap` `PCFSoftShadowMap` `RED_GREEN_RGTC2_Format` `RED_RGTC1_Format` `REVISION` `RGBADepthPacking` `RGBAFormat` `RGBAIntegerFormat` `RGBA_ASTC_10x10_Format` `RGBA_ASTC_10x5_Format` `RGBA_ASTC_10x6_Format` `RGBA_ASTC_10x8_Format` `RGBA_ASTC_12x10_Format` `RGBA_ASTC_12x12_Format` `RGBA_ASTC_4x4_Format` `RGBA_ASTC_5x4_Format` `RGBA_ASTC_5x5_Format` `RGBA_ASTC_6x5_Format` `RGBA_ASTC_6x6_Format` `RGBA_ASTC_8x5_Format` `RGBA_ASTC_8x6_Format` `RGBA_ASTC_8x8_Format` `RGBA_BPTC_Format` `RGBA_ETC2_EAC_Format` `RGBA_PVRTC_2BPPV1_Format` `RGBA_PVRTC_4BPPV1_Format` `RGBA_S3TC_DXT1_Format` `RGBA_S3TC_DXT3_Format` `RGBA_S3TC_DXT5_Format` `RGB_BPTC_SIGNED_Format` `RGB_BPTC_UNSIGNED_Format` `RGB_ETC1_Format` `RGB_ETC2_Format` `RGB_PVRTC_2BPPV1_Format` `RGB_PVRTC_4BPPV1_Format` `RGB_S3TC_DXT1_Format` `RGFormat` `RGIntegerFormat` `Rec709Primaries` `RedFormat` `RedIntegerFormat` `ReinhardToneMapping` `RepeatWrapping` `ReplaceStencilOp` `ReverseSubtractEquation` `SIGNED_RED_GREEN_RGTC2_Format` `SIGNED_RED_RGTC1_Format` `SRGBColorSpace` `SRGBTransfer` `ShaderChunk` `ShaderLib` `ShortType` `SrcAlphaFactor` `SrcAlphaSaturateFactor` `SrcColorFactor` `StaticCopyUsage` `StaticDrawUsage` `StaticReadUsage` `StreamCopyUsage` `StreamDrawUsage` `StreamReadUsage` `SubtractEquation` `SubtractiveBlending` `TOUCH` `TangentSpaceNormalMap` `TriangleFanDrawMode` `TriangleStripDrawMode` `TrianglesDrawMode` `TwoPassDoubleSide` `UVMapping` `UniformsLib` `UniformsUtils` `UnsignedByteType` `UnsignedInt248Type` `UnsignedIntType` `UnsignedShort4444Type` `UnsignedShort5551Type` `UnsignedShortType` `VSMShadowMap` `WebGLCoordinateSystem` `WebGPUCoordinateSystem` `WrapAroundEnding` `ZeroCurvatureEnding` `ZeroFactor` `ZeroSlopeEnding` `ZeroStencilOp` `_SRGBAFormat` `sRGBEncoding`

## 扩展（`three/addons/`，参考工程里已经放好的文件）

其余扩展模块从 npm 包 `three@0.160.1` 的 `examples/jsm/` 取同路径文件，直接读那个文件核对；白名单之外的扩展不能用。

### `three/addons/controls/DragControls.js`

- `DragControls` extends `EventDispatcher`：构造 (_objects, _camera, _domElement)；属性 activate deactivate dispose enabled getObjects getRaycaster recursive transformGroup

### `three/addons/controls/OrbitControls.js`

- `OrbitControls` extends `EventDispatcher`：构造 (object, domElement)；属性 autoRotate autoRotateSpeed cursor dampingFactor dispose domElement enableDamping enablePan enableRotate enableZoom enabled getAzimuthalAngle getDistance getPolarAngle keyPanSpeed keys listenToKeyEvents maxAzimuthAngle maxDistance maxPolarAngle maxTargetRadius maxZoom minAzimuthAngle minDistance minPolarAngle minTargetRadius minZoom mouseButtons object panSpeed position0 reset rotateSpeed saveState screenSpacePanning stopListenToKeyEvents target target0 touches update zoom0 zoomSpeed zoomToCursor

### `three/addons/environments/RoomEnvironment.js`

- `RoomEnvironment` extends `Scene`：构造 (renderer = null)；方法 dispose

### `three/addons/geometries/TextGeometry.js`

- `TextGeometry` extends `ExtrudeGeometry`：构造 (text, parameters = {})；属性 type

### `three/addons/lines/Line2.js`

- `Line2` extends `LineSegments2`：构造 (geometry = new LineGeometry(), material = new LineMaterial( { color: Math.random() * 0xffffff } ))；属性 isLine2 type

### `three/addons/lines/LineGeometry.js`

- `LineGeometry` extends `LineSegmentsGeometry`：方法 fromLine setColors setPositions；属性 isLineGeometry type

### `three/addons/lines/LineMaterial.js`

- `LineMaterial` extends `ShaderMaterial`：构造 (parameters)；存取器 alphaToCoverage color dashOffset dashScale dashSize dashed gapSize linewidth opacity resolution worldUnits；属性 isLineMaterial

### `three/addons/lines/LineSegments2.js`

- `LineSegments2` extends `Mesh`：构造 (geometry = new LineSegmentsGeometry(), material = new LineMaterial( { color: Math.random() * 0xffffff } ))；方法 computeLineDistances raycast；属性 isLineSegments2 type

### `three/addons/lines/LineSegmentsGeometry.js`

- `LineSegmentsGeometry` extends `InstancedBufferGeometry`：方法 applyMatrix applyMatrix4 computeBoundingBox computeBoundingSphere fromEdgesGeometry fromLineSegments fromMesh fromWireframeGeometry setColors setPositions toJSON；属性 isLineSegmentsGeometry type

### `three/addons/loaders/FontLoader.js`

- `Font`：构造 (data)；方法 generateShapes；属性 data isFont type
- `FontLoader` extends `Loader`：构造 (manager)；方法 load parse

### `three/addons/loaders/GLTFLoader.js`

- `GLTFLoader` extends `Loader`：构造 (manager)；方法 load parse parseAsync register setDDSLoader setDRACOLoader setKTX2Loader setMeshoptDecoder unregister；属性 dracoLoader ktx2Loader meshoptDecoder pluginCallbacks

### `three/addons/loaders/MTLLoader.js`

- `MTLLoader` extends `Loader`：构造 (manager)；方法 load parse setMaterialOptions

### `three/addons/loaders/OBJLoader.js`

- `OBJLoader` extends `Loader`：构造 (manager)；方法 load parse setMaterials；属性 materials

### `three/addons/loaders/PCDLoader.js`

- `PCDLoader` extends `Loader`：构造 (manager)；方法 load parse；属性 littleEndian

### `three/addons/loaders/PLYLoader.js`

- `PLYLoader` extends `Loader`：构造 (manager)；方法 load parse setCustomPropertyNameMapping setPropertyNameMapping；属性 customPropertyMapping propertyNameMapping

### `three/addons/loaders/RGBELoader.js`

- `RGBELoader` extends `DataTextureLoader`：构造 (manager)；方法 load parse setDataType；属性 type

### `three/addons/loaders/STLLoader.js`

- `STLLoader` extends `Loader`：构造 (manager)；方法 load parse

### `three/addons/objects/Reflector.js`

- `Reflector` extends `Mesh`：构造 (geometry, options = {})；属性 camera dispose getRenderTarget isReflector material onBeforeRender type

### `three/addons/objects/Sky.js`

- `Sky` extends `Mesh`：属性 isSky

### `three/addons/postprocessing/EffectComposer.js`

- `EffectComposer`：构造 (renderer, renderTarget)；方法 addPass dispose insertPass isLastEnabledPass removePass render reset setPixelRatio setSize swapBuffers；属性 clock copyPass passes readBuffer renderTarget1 renderTarget2 renderToScreen renderer writeBuffer

### `three/addons/postprocessing/MaskPass.js`

- `ClearMaskPass` extends `Pass`：方法 render；属性 needsSwap
- `MaskPass` extends `Pass`：构造 (scene, camera)；方法 render；属性 camera clear inverse needsSwap scene

### `three/addons/postprocessing/OutputPass.js`

- `OutputPass` extends `Pass`：方法 dispose render；属性 fsQuad material uniforms

### `three/addons/postprocessing/Pass.js`

- `FullScreenQuad`：构造 (material)；方法 dispose render；存取器 material
- `Pass`：方法 render；属性 clear enabled isPass needsSwap renderToScreen

### `three/addons/postprocessing/RenderPass.js`

- `RenderPass` extends `Pass`：构造 (scene, camera, overrideMaterial = null, clearColor = null, clearAlpha = null)；方法 render；属性 camera clear clearAlpha clearColor clearDepth needsSwap overrideMaterial scene

### `three/addons/postprocessing/ShaderPass.js`

- `ShaderPass` extends `Pass`：构造 (shader, textureID)；方法 dispose render；属性 fsQuad textureID

### `three/addons/postprocessing/UnrealBloomPass.js`

- `UnrealBloomPass` extends `Pass`：构造 (resolution, strength, radius, threshold)；方法 dispose getCompositeMaterial getSeperableBlurMaterial render setSize；属性 basic blendMaterial bloomTintColors clearColor compositeMaterial copyUniforms enabled fsQuad highPassUniforms materialHighPassFilter nMips needsSwap oldClearAlpha radius renderTargetBright renderTargetsHorizontal renderTargetsVertical resolution separableBlurMaterials strength threshold

### `three/addons/shaders/CopyShader.js`

- 常量和对象：`CopyShader`

### `three/addons/shaders/FXAAShader.js`

- 常量和对象：`FXAAShader`

### `three/addons/shaders/LuminosityHighPassShader.js`

- 常量和对象：`LuminosityHighPassShader`

### `three/addons/shaders/OutputShader.js`

- 常量和对象：`OutputShader`

### `three/addons/utils/BufferGeometryUtils.js`

- 函数：`computeMikkTSpaceTangents` `computeMorphedAttributes` `estimateBytesUsed` `interleaveAttributes` `mergeAttributes` `mergeBufferAttributes` `mergeBufferGeometries` `mergeGeometries` `mergeGroups` `mergeVertices` `toCreasedNormals` `toTrianglesDrawMode`
- 常量和对象：`deepCloneAttribute` `deinterleaveAttribute` `deinterleaveGeometry`
