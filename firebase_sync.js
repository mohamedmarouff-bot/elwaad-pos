// كود المزامنة السحابية الفورية بين الموبايلات والكاشير (Firebase Realtime Database)
// ضع بيانات مشروعك من Firebase Console بالأسفل لتفعيل المزامنة اللحظية

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "alwaad-brand.firebaseapp.com",
  databaseURL: "https://alwaad-brand-default-rtdb.firebaseio.com",
  projectId: "alwaad-brand",
  storageBucket: "alwaad-brand.appspot.com",
  messagingSenderId: "000000000000",
  appId: "YOUR_APP_ID"
};

function syncToCloud(localState) {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") {
    console.warn("يرجى إدخال مفاتيح Firebase لتفعيل المزامنة السحابية");
    return;
  }
  fetch(`${firebaseConfig.databaseURL}/alwaad_store.json`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      updatedAt: new Date().toISOString(),
      data: localState
    })
  }).then(() => console.log("تمت المزامنة السحابية بنجاح"));
}

function pullFromCloud(callback) {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey === "YOUR_API_KEY") return;
  fetch(`${firebaseConfig.databaseURL}/alwaad_store.json`)
    .then(res => res.json())
    .then(payload => {
      if (payload && payload.data && typeof callback === 'function') {
        callback(payload.data);
      }
    });
}