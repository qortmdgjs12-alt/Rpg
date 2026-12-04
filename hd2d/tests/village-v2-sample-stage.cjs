// Preload only with village-capture.playwright.cjs. Stage an unplaced GLB immediately
// before the harness captures its frame. The disposable browser owns all scene edits.
const { chromium } = require('playwright');
const sample = process.env.VILLAGE_SAMPLE;
if (!['forge_shop', 'smiths_lodging'].includes(sample)) throw Error('Unknown VILLAGE_SAMPLE');
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...options) => {
  const browser = await launch(...options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...options) => {
    const context = await newContext(...options);
    const newSession = context.newCDPSession.bind(context);
    context.newCDPSession = async page => {
      const session = await newSession(page);
      const send = session.send.bind(session);
      session.send = async (method, params) => {
        if (method === 'Page.captureScreenshot') {
          await page.evaluate(async name => {
            const THREE = await import('three');
            const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
            const { scene } = await new GLTFLoader().loadAsync(
              'assets/hd2d/moonlit-village/v2-round1/samples/' + name + '.glb');
            // Isolated product photograph, identical scale and lighting for both samples.
            const studio = new THREE.Scene();
            studio.background = new THREE.Color(0x344150);
            studio.add(scene);
            scene.rotation.y = -.32;
            studio.add(new THREE.HemisphereLight(0xfff1df, 0xa5b1c1, 2));
            const key = new THREE.DirectionalLight(0xffe4c3, 3);
            key.position.set(-5,8,5);
            studio.add(key);
            const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200),
              new THREE.MeshStandardMaterial({color:0x465365,roughness:1}));
            ground.rotation.x = -Math.PI/2;
            ground.position.y = -.01;
            studio.add(ground);
            const renderer = new THREE.WebGLRenderer({antialias:true, preserveDrawingBuffer:true});
            renderer.setSize(innerWidth,innerHeight);
            renderer.shadowMap.enabled = true;
            key.castShadow = true;
            key.shadow.normalBias = .018;
            Object.assign(key.shadow.camera,{left:-9,right:9,top:10,bottom:-10});
            key.shadow.camera.updateProjectionMatrix();
            key.shadow.mapSize.set(1024,1024);
            scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
            ground.receiveShadow = true;
            const pitch = THREE.MathUtils.degToRad(HD2D.view.pitch);
            const camera = new THREE.OrthographicCamera(-5.7*innerWidth/innerHeight,5.7*innerWidth/innerHeight,5.7,-5.7,.1,100);
            camera.position.set(0,3.95+22*Math.sin(pitch),22*Math.cos(pitch));
            camera.lookAt(0,3.95,0);
            Object.assign(renderer.domElement.style,{position:'fixed',inset:'0',zIndex:'2147483647'});
            document.body.appendChild(renderer.domElement);
            renderer.render(studio,camera);
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }, sample);
        }
        return send(method, params);
      };
      return session;
    };
    return context;
  };
  return browser;
};
