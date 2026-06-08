import { useState, useEffect, useRef, useCallback } from "react";
import { QRCodeSVG as QRCode } from "qrcode.react";

// ─── LOCALSTORAGE HELPERS ────────────────────────────────────────────────────
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

// ─── CONSTANTS ───────────────────────────────────────────────────────────────
const MEMBER_COLORS = ["#FF6B6B","#6B8CFF","#2A9D8F","#C46BFF","#FF9A3C","#A8FF3E","#FF6BCB","#6BFFD4"];

const CATEGORIES = [
  { icon: "🍖", label: "Comida"          },
  { icon: "🏠", label: "Alojamiento"     },
  { icon: "⛽", label: "Transporte"      },
  { icon: "🎉", label: "Entretenimiento" },
  { icon: "🛒", label: "Compras"         },
  { icon: "🎿", label: "Actividades"     },
  { icon: "💊", label: "Salud"           },
];

// DSD
// ─── HELPERS ────────────────────────────────────────────────────────────────
function calcBalances(expenses, members) {
  const bal = {};
  members.forEach(m => bal[m.id] = 0);
  expenses.forEach(e => {
    const share = e.amount / e.participants.length;
    e.participants.forEach(pid => { bal[pid] = (bal[pid] || 0) - share; });
    bal[e.paidBy] = (bal[e.paidBy] || 0) + e.amount;
  });
  return bal;
}

function fmt(n) {
  return "$" + Math.round(Math.abs(n)).toLocaleString("es-AR");
}

// ─── WHATSAPP HELPERS ────────────────────────────────────────────────────────
function sendWhatsApp(phone, message) {
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  window.open(url, "_blank");
}

function buildReminderMsg(debtorName, creditorName, amount, groupName) {
  return `Hola ${debtorName}! 👋\n\nTe recuerdo que le debés ${fmt(amount)} a ${creditorName} del grupo "${groupName}".\n\nPodés saldar la deuda fácil por Mercado Pago 💸\n\n_Enviado desde WhoPays_ 🟢`;
}

function buildGroupInviteMsg(groupName, inviteLink) {
  return `¡Hola! Te invito a unirte al grupo *${groupName}* en WhoPays 🟢\n\nDividimos los gastos del viaje fácil y sin drama.\n\n👉 Entrá acá: ${inviteLink}`;
}

// ─── MERCADO PAGO HELPER ─────────────────────────────────────────────────────
// Abre el flujo de pago de Mercado Pago con los datos pre-cargados.
// En producción reemplazá con tu integración real via Checkout Pro.
function openMercadoPago({ amount, description, payerName }) {
  // URL de ejemplo — en producción usar la API de MP para generar un preference_id
  const mpUrl = `https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=DEMO&amount=${amount}&description=${encodeURIComponent(description)}`;
  window.open(mpUrl, "_blank");
}

// ─── TOAST ──────────────────────────────────────────────────────────────────
function useToast() {
  const [toast, setToast] = useState(null);
  const show = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);
  return [toast, show];
}

function Toast({ msg }) {
  if (!msg) return null;
  return (
    <div style={{
      position:"fixed", bottom:32, left:"50%", transform:"translateX(-50%)",
      background:"#1A1A1A", border:"0.5px solid rgba(168,255,62,0.35)",
      borderRadius:20, padding:"10px 20px", fontSize:13, color:"#fff",
      whiteSpace:"nowrap", zIndex:9999,
      animation:"fadeInUp 0.25s ease", pointerEvents:"none",
    }}>{msg}</div>
  );
}

function Avatar({ id, color, size = 36, style: s = {} }) {
  return (
    <div style={{
      width:size, height:size, borderRadius:"50%", background:color,
      display:"flex", alignItems:"center", justifyContent:"center",
      fontSize:size*0.33, fontWeight:500, color:"#fff", flexShrink:0, ...s,
    }}>{id}</div>
  );
}

// ─── MODAL BASE ──────────────────────────────────────────────────────────────
function Modal({ onClose, children }) {
  return (
    <div onClick={onClose} style={{
      position:"fixed", inset:0, background:"rgba(0,0,0,0.7)", zIndex:1000,
      display:"flex", alignItems:"flex-end", justifyContent:"center",
    }}>
      <div onClick={e=>e.stopPropagation()} style={{
        width:"100%", maxWidth:390, background:"#141414",
        borderRadius:"24px 24px 0 0", padding:"24px 20px 36px",
        border:"0.5px solid rgba(255,255,255,0.1)",
        animation:"slideUp 0.25s ease",
      }}>
        <div style={{width:36,height:4,borderRadius:2,background:"rgba(255,255,255,0.15)",margin:"0 auto 20px"}}/>
        {children}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// FEATURE 1 — COMPARTIR QR
// ═══════════════════════════════════════════════════════════════════════════════
function QRModal({ group, members, onClose, showToast }) {
  const [tab, setTab] = useState("grupo"); // "grupo" | "pago"
  const [payTarget, setPayTarget] = useState(members.find(m=>!m.you));

  const copyLink = () => {
    navigator.clipboard.writeText(group.inviteLink).then(() => showToast("¡Link copiado al portapapeles 📋"));
  };

  const shareWA = () => {
    const msg = buildGroupInviteMsg(group.name, group.inviteLink);
    sendWhatsApp("", msg); // abre WA sin número, el usuario elige
  };

  return (
    <Modal onClose={onClose}>
      <div style={{fontSize:18,fontWeight:500,color:"#fff",marginBottom:4,textAlign:"center"}}>Compartir grupo</div>
      <div style={{fontSize:13,color:"rgba(255,255,255,0.4)",marginBottom:16,textAlign:"center"}}>{group.name}</div>

      {/* Tabs */}
      <div style={{display:"flex",gap:6,marginBottom:20}}>
        {[["grupo","Invitar al grupo"],["pago","QR de pago"]].map(([id,label])=>(
          <div key={id} onClick={()=>setTab(id)} style={{flex:1,textAlign:"center",padding:"9px 0",borderRadius:12,fontSize:13,cursor:"pointer",background:tab===id?"rgba(168,255,62,0.12)":"#1A1A1A",color:tab===id?"#A8FF3E":"rgba(255,255,255,0.4)",border:`0.5px solid ${tab===id?"rgba(168,255,62,0.3)":"rgba(255,255,255,0.08)"}`}}>
            {label}
          </div>
        ))}
      </div>

      {tab === "grupo" && (
        <>
          {/* QR Code real */}
          <div style={{display:"flex",justifyContent:"center",marginBottom:16}}>
            <div style={{background:"#fff",borderRadius:16,padding:16,display:"inline-block"}}>
              <QRCode value={group.inviteLink} size={160} level="M" />
            </div>
          </div>
          <div style={{background:"#1A1A1A",borderRadius:12,padding:"10px 14px",marginBottom:16,display:"flex",alignItems:"center",gap:8}}>
            <div style={{flex:1,fontSize:12,color:"rgba(255,255,255,0.4)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{group.inviteLink}</div>
            <div onClick={copyLink} style={{fontSize:12,color:"#A8FF3E",cursor:"pointer",flexShrink:0,fontWeight:500}}>Copiar</div>
          </div>
          <div style={{display:"flex",gap:8}}>
            <div onClick={copyLink} style={{flex:1,background:"#1A1A1A",borderRadius:14,padding:14,textAlign:"center",cursor:"pointer",border:"0.5px solid rgba(255,255,255,0.08)"}}>
              <div style={{fontSize:22,marginBottom:4}}>📋</div>
              <div style={{fontSize:12,color:"#fff",fontWeight:500}}>Copiar link</div>
            </div>
            <div onClick={shareWA} style={{flex:1,background:"rgba(37,211,102,0.1)",borderRadius:14,padding:14,textAlign:"center",cursor:"pointer",border:"0.5px solid rgba(37,211,102,0.2)"}}>
              <div style={{fontSize:22,marginBottom:4}}>💬</div>
              <div style={{fontSize:12,color:"#25D366",fontWeight:500}}>WhatsApp</div>
            </div>
            <div onClick={()=>{ if(navigator.share) navigator.share({title:group.name,url:group.inviteLink}); else showToast("Compartí el link manualmente"); }} style={{flex:1,background:"rgba(107,140,255,0.1)",borderRadius:14,padding:14,textAlign:"center",cursor:"pointer",border:"0.5px solid rgba(107,140,255,0.2)"}}>
              <div style={{fontSize:22,marginBottom:4}}>📤</div>
              <div style={{fontSize:12,color:"#6B8CFF",fontWeight:500}}>Compartir</div>
            </div>
          </div>
        </>
      )}

      {tab === "pago" && (
        <>
          <div style={{fontSize:13,color:"rgba(255,255,255,0.4)",marginBottom:12}}>Escanear para pagarle a:</div>
          <div style={{display:"flex",gap:8,marginBottom:16,overflowX:"auto",paddingBottom:4}}>
            {members.filter(m=>!m.you).map(m=>(
              <div key={m.id} onClick={()=>setPayTarget(m)} style={{flexShrink:0,display:"flex",flexDirection:"column",alignItems:"center",gap:4,cursor:"pointer"}}>
                <Avatar id={m.id} color={m.color} size={36} s={{border:`2px solid ${payTarget?.id===m.id?"#A8FF3E":"transparent"}`}}/>
                <div style={{fontSize:10,color:payTarget?.id===m.id?"#A8FF3E":"rgba(255,255,255,0.4)"}}>{m.name.split(" ")[0]}</div>
              </div>
            ))}
          </div>
          {payTarget && (
            <div style={{display:"flex",justifyContent:"center",marginBottom:16}}>
              <div style={{background:"#fff",borderRadius:16,padding:16,display:"inline-block"}}>
                <QRCode value={`https://mpago.la/pay/${payTarget.id.toLowerCase()}-whopays`} size={160} level="M" />
              </div>
            </div>
          )}
          <div style={{textAlign:"center",fontSize:13,color:"rgba(255,255,255,0.4)"}}>
            Escaneá con Mercado Pago para pagarle a <span style={{color:"#fff",fontWeight:500}}>{payTarget?.name}</span>
          </div>
        </>
      )}
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// FEATURE 2 — FONDO COMÚN
// ═══════════════════════════════════════════════════════════════════════════════
function FondoComunScreen({ fondo, setFondo, members, onBack, showToast }) {
  const [modal, setModal] = useState(null); // "aportar" | "retirar"
  const [monto, setMonto] = useState("");
  const [desc, setDesc]   = useState("");
  const [who, setWho]     = useState("ML");

  const totalAportes = fondo.aportes.reduce((s,a)=>s+a.amount, 0);

  const handleAporte = () => {
    const n = parseFloat(monto) || 0;
    if (n <= 0) return;
    const nuevo = { id: Date.now(), who, amount: n, desc: desc||"Aporte al fondo", date: new Date().toISOString().slice(0,10) };
    setFondo(f => ({ ...f, saldo: f.saldo + n, aportes: [...f.aportes, nuevo] }));
    showToast(`✅ Aporte de ${fmt(n)} registrado`);
    setModal(null); setMonto(""); setDesc("");
  };

  const handleRetiro = () => {
    const n = parseFloat(monto) || 0;
    if (n <= 0 || n > fondo.saldo) { showToast("❌ Saldo insuficiente"); return; }
    setFondo(f => ({ ...f, saldo: f.saldo - n }));
    showToast(`💸 Retiro de ${fmt(n)} registrado`);
    setModal(null); setMonto(""); setDesc("");
  };

  // Aporte por persona
  const aportePorPersona = {};
  fondo.aportes.forEach(a => { aportePorPersona[a.who] = (aportePorPersona[a.who]||0) + a.amount; });

  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Fondo común 💰</div>
        <div style={{width:36}}/>
      </div>

      {/* Saldo hero */}
      <div style={{margin:"20px 20px 0",background:"linear-gradient(135deg,#C46BFF,#6B8CFF)",borderRadius:20,padding:24,position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-30,right:-30,width:120,height:120,borderRadius:"50%",background:"rgba(255,255,255,0.1)"}}/>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.6)",marginBottom:4,textTransform:"uppercase",letterSpacing:0.8}}>Saldo disponible</div>
        <div style={{fontSize:40,fontWeight:500,color:"#fff",letterSpacing:-1,marginBottom:8}}>{fmt(fondo.saldo)}</div>
        <div style={{fontSize:13,color:"rgba(255,255,255,0.6)"}}>Total aportado: {fmt(totalAportes)}</div>
      </div>

      {/* Actions */}
      <div style={{display:"flex",gap:10,padding:"14px 20px 0"}}>
        <div onClick={()=>setModal("aportar")} style={{flex:1,background:"rgba(168,255,62,0.1)",border:"0.5px solid rgba(168,255,62,0.25)",borderRadius:16,padding:16,textAlign:"center",cursor:"pointer"}}>
          <div style={{fontSize:24,marginBottom:4}}>➕</div>
          <div style={{fontSize:14,color:"#A8FF3E",fontWeight:500}}>Aportar</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginTop:2}}>Sumar al fondo</div>
        </div>
        <div onClick={()=>setModal("retirar")} style={{flex:1,background:"rgba(255,107,107,0.08)",border:"0.5px solid rgba(255,107,107,0.2)",borderRadius:16,padding:16,textAlign:"center",cursor:"pointer"}}>
          <div style={{fontSize:24,marginBottom:4}}>💸</div>
          <div style={{fontSize:14,color:"#FF6B6B",fontWeight:500}}>Retirar</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginTop:2}}>Usar del fondo</div>
        </div>
        <div onClick={()=>openMercadoPago({amount:fondo.saldo,description:"Fondo común WhoPays",payerName:"Grupo"})} style={{flex:1,background:"rgba(255,154,60,0.08)",border:"0.5px solid rgba(255,154,60,0.2)",borderRadius:16,padding:16,textAlign:"center",cursor:"pointer"}}>
          <div style={{fontSize:24,marginBottom:4}}>💳</div>
          <div style={{fontSize:14,color:"#FF9A3C",fontWeight:500}}>Cobrar</div>
          <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginTop:2}}>Mercado Pago</div>
        </div>
      </div>

      {/* Aportes por persona */}
      <div style={{padding:"16px 20px 0"}}>
        <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>Aportes por persona</div>
        {members.filter(m=>aportePorPersona[m.id]).map(m=>{
          const aporte = aportePorPersona[m.id] || 0;
          const pct = totalAportes > 0 ? aporte/totalAportes : 0;
          return (
            <div key={m.id} style={{background:"#1A1A1A",borderRadius:14,padding:"11px 14px",marginBottom:8}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                <Avatar id={m.id} color={m.color} size={32}/>
                <div style={{flex:1,fontSize:14,color:"#fff",fontWeight:500}}>{m.name}{m.you?" (vos)":""}</div>
                <div style={{fontSize:14,fontWeight:500,color:"#A8FF3E"}}>{fmt(aporte)}</div>
              </div>
              <div style={{height:4,background:"rgba(255,255,255,0.06)",borderRadius:2,overflow:"hidden"}}>
                <div style={{height:"100%",background:m.color,borderRadius:2,width:`${pct*100}%`,transition:"width 0.5s ease"}}/>
              </div>
            </div>
          );
        })}
      </div>

      {/* Historial */}
      <div style={{padding:"14px 20px 0"}}>
        <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>Historial</div>
        {[...fondo.aportes].reverse().map(a=>{
          const m = members.find(x=>x.id===a.who);
          return (
            <div key={a.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 0",borderBottom:"0.5px solid rgba(255,255,255,0.05)"}}>
              <Avatar id={m.id} color={m.color} size={30}/>
              <div style={{flex:1}}>
                <div style={{fontSize:13,color:"#fff",fontWeight:500}}>{a.desc}</div>
                <div style={{fontSize:11,color:"rgba(255,255,255,0.35)"}}>{m.name} · {a.date.slice(5).replace("-","/")}</div>
              </div>
              <div style={{fontSize:14,fontWeight:500,color:"#A8FF3E"}}>+{fmt(a.amount)}</div>
            </div>
          );
        })}
      </div>

      {/* Modals */}
      {modal && (
        <Modal onClose={()=>setModal(null)}>
          <div style={{fontSize:18,fontWeight:500,color:"#fff",marginBottom:16,textAlign:"center"}}>
            {modal==="aportar"?"Aportar al fondo":"Retirar del fondo"}
          </div>
          {modal==="aportar" && (
            <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:10}}>
              <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:3}}>¿Quién aporta?</div>
              <select value={who} onChange={e=>setWho(e.target.value)} style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%",cursor:"pointer"}}>
                {members.map(m=><option key={m.id} value={m.id} style={{background:"#1A1A1A"}}>{m.name}{m.you?" (vos)":""}</option>)}
              </select>
            </div>
          )}
          <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:10}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:3}}>Monto</div>
            <input value={monto} onChange={e=>setMonto(e.target.value)} placeholder="0" inputMode="numeric" style={{fontSize:24,fontWeight:500,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%"}}/>
          </div>
          <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:16}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:3}}>Descripción (opcional)</div>
            <input value={desc} onChange={e=>setDesc(e.target.value)} placeholder={modal==="aportar"?"Ej: Para el asado":"Ej: Nafta de vuelta"} style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%"}}/>
          </div>
          <div onClick={modal==="aportar"?handleAporte:handleRetiro} style={{background:modal==="aportar"?"#A8FF3E":"#FF6B6B",borderRadius:14,padding:15,textAlign:"center",fontSize:15,fontWeight:500,color:modal==="aportar"?"#0D0D0D":"#fff",cursor:"pointer"}}>
            {modal==="aportar"?"✅ Confirmar aporte":"💸 Confirmar retiro"}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// FEATURE 3 — WHATSAPP RECORDATORIOS
// ═══════════════════════════════════════════════════════════════════════════════
function WhatsAppReminderModal({ debtor, creditor, amount, group, onClose }) {
  const msg = buildReminderMsg(debtor.name.split(" ")[0], creditor.name.split(" ")[0], amount, group.name);

  return (
    <Modal onClose={onClose}>
      <div style={{fontSize:18,fontWeight:500,color:"#fff",marginBottom:4,textAlign:"center"}}>Recordatorio por WhatsApp</div>
      <div style={{fontSize:13,color:"rgba(255,255,255,0.4)",marginBottom:16,textAlign:"center"}}>Para {debtor.name}</div>

      {/* Preview del mensaje */}
      <div style={{background:"#1A1A1A",borderRadius:14,padding:14,marginBottom:16}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:8,textTransform:"uppercase",letterSpacing:0.5}}>Vista previa del mensaje</div>
        <div style={{background:"rgba(37,211,102,0.08)",border:"0.5px solid rgba(37,211,102,0.2)",borderRadius:12,padding:12,fontSize:13,color:"rgba(255,255,255,0.8)",lineHeight:1.6,whiteSpace:"pre-line"}}>
          {msg}
        </div>
      </div>

      <div style={{display:"flex",alignItems:"center",gap:10,background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:16}}>
        <Avatar id={debtor.id} color={debtor.color} size={36}/>
        <div style={{flex:1}}>
          <div style={{fontSize:14,color:"#fff",fontWeight:500}}>{debtor.name}</div>
          <div style={{fontSize:12,color:"rgba(255,255,255,0.35)"}}>+{debtor.phone}</div>
        </div>
        <div style={{fontSize:15,fontWeight:500,color:"#FF6B6B"}}>{fmt(amount)}</div>
      </div>

      <div style={{display:"flex",gap:8}}>
        <div onClick={onClose} style={{flex:1,background:"#1A1A1A",borderRadius:14,padding:14,textAlign:"center",fontSize:14,color:"rgba(255,255,255,0.5)",cursor:"pointer",border:"0.5px solid rgba(255,255,255,0.08)"}}>
          Cancelar
        </div>
        <div onClick={()=>{ sendWhatsApp(debtor.phone, msg); onClose(); }} style={{flex:2,background:"#25D366",borderRadius:14,padding:14,textAlign:"center",fontSize:14,fontWeight:500,color:"#fff",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
          💬 Enviar por WhatsApp
        </div>
      </div>
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// FEATURE 4 — MERCADO PAGO
// ═══════════════════════════════════════════════════════════════════════════════
function MercadoPagoModal({ debtor, creditor, amount, onClose, showToast }) {
  const [step, setStep] = useState("preview"); // "preview" | "processing" | "done"

  const handlePay = () => {
    setStep("processing");
    setTimeout(() => {
      setStep("done");
      // En producción: llamar a tu backend para crear un preference_id en MP
      openMercadoPago({ amount, description: `WhoPays - Deuda con ${creditor.name}`, payerName: debtor.name });
    }, 1200);
  };

  return (
    <Modal onClose={onClose}>
      {step === "preview" && (
        <>
          <div style={{textAlign:"center",marginBottom:20}}>
            <div style={{fontSize:32,marginBottom:8}}>💳</div>
            <div style={{fontSize:18,fontWeight:500,color:"#fff",marginBottom:4}}>Saldar con Mercado Pago</div>
            <div style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>Pagá tu deuda al instante</div>
          </div>

          {/* De → A */}
          <div style={{background:"#1A1A1A",borderRadius:16,padding:16,marginBottom:14}}>
            <div style={{display:"flex",alignItems:"center",gap:0,justifyContent:"space-between"}}>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
                <Avatar id={debtor.id} color={debtor.color} size={44}/>
                <div style={{fontSize:12,color:"rgba(255,255,255,0.5)"}}>{debtor.name.split(" ")[0]}</div>
                <div style={{fontSize:10,color:"rgba(255,255,255,0.25)"}}>deudor</div>
              </div>
              <div style={{flex:1,textAlign:"center"}}>
                <div style={{fontSize:22,marginBottom:4}}>→</div>
                <div style={{fontSize:22,fontWeight:500,color:"#fff",letterSpacing:-0.5}}>{fmt(amount)}</div>
              </div>
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:6}}>
                <Avatar id={creditor.id} color={creditor.color} size={44}/>
                <div style={{fontSize:12,color:"rgba(255,255,255,0.5)"}}>{creditor.name.split(" ")[0]}</div>
                <div style={{fontSize:10,color:"rgba(255,255,255,0.25)"}}>recibe</div>
              </div>
            </div>
          </div>

          {/* Métodos */}
          <div style={{fontSize:12,color:"rgba(255,255,255,0.35)",marginBottom:8,textTransform:"uppercase",letterSpacing:0.5}}>Método de pago</div>
          {[
            ["💳","Tarjeta de crédito/débito","Sin comisión con Mercado Pago"],
            ["🏦","Transferencia bancaria","Acreditación inmediata"],
            ["💰","Saldo en Mercado Pago","Si tenés saldo disponible"],
          ].map(([ic,title,sub])=>(
            <div key={title} style={{display:"flex",alignItems:"center",gap:12,background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:8,border:"0.5px solid rgba(255,255,255,0.06)",cursor:"pointer"}}>
              <div style={{fontSize:22,flexShrink:0}}>{ic}</div>
              <div style={{flex:1}}>
                <div style={{fontSize:13,color:"#fff",fontWeight:500}}>{title}</div>
                <div style={{fontSize:11,color:"rgba(255,255,255,0.35)"}}>{sub}</div>
              </div>
              <div style={{fontSize:14,color:"rgba(255,255,255,0.2)"}}>›</div>
            </div>
          ))}

          <div onClick={handlePay} style={{background:"#009EE3",borderRadius:16,padding:16,textAlign:"center",fontSize:15,fontWeight:500,color:"#fff",cursor:"pointer",marginTop:6,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
            💳 Ir a Mercado Pago
          </div>
        </>
      )}

      {step === "processing" && (
        <div style={{textAlign:"center",padding:"20px 0"}}>
          <div style={{fontSize:48,marginBottom:16,animation:"spin 1s linear infinite"}}>⏳</div>
          <div style={{fontSize:16,fontWeight:500,color:"#fff",marginBottom:4}}>Procesando pago...</div>
          <div style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>Abriendo Mercado Pago</div>
        </div>
      )}

      {step === "done" && (
        <div style={{textAlign:"center",padding:"20px 0"}}>
          <div style={{fontSize:48,marginBottom:16}}>✅</div>
          <div style={{fontSize:18,fontWeight:500,color:"#fff",marginBottom:4}}>¡Redirigiendo!</div>
          <div style={{fontSize:13,color:"rgba(255,255,255,0.4)",marginBottom:24}}>Completá el pago en Mercado Pago y la deuda se actualizará automáticamente.</div>
          <div onClick={onClose} style={{background:"#A8FF3E",borderRadius:14,padding:14,fontSize:14,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}}>Entendido</div>
        </div>
      )}
    </Modal>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
// SCREENS (unchanged but now wired to new features)
// ═══════════════════════════════════════════════════════════════════════════════

function Onboarding({ onDone }) {
  const [step, setStep] = useState(0);

  if (step === -1) return <SetupScreen onDone={onDone} />;

  if (step === 0) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",minHeight:"100%",padding:"40px 28px",textAlign:"center",position:"relative",overflow:"hidden",background:"#0D0D0D"}}>
      <div style={{position:"absolute",top:-80,right:-80,width:280,height:280,borderRadius:"50%",background:"#A8FF3E",opacity:0.07,pointerEvents:"none"}}/>
      <div style={{position:"absolute",bottom:-60,left:-60,width:200,height:200,borderRadius:"50%",background:"#6B8CFF",opacity:0.07,pointerEvents:"none"}}/>
      <div style={{fontSize:36,fontWeight:500,color:"#fff",letterSpacing:-1,marginBottom:6}}>Who<span style={{color:"#A8FF3E"}}>Pays</span></div>
      <div style={{fontSize:14,color:"rgba(255,255,255,0.4)",marginBottom:44}}>Gastá tranquilo. Dividí justo.</div>
      <div style={{marginBottom:40,display:"flex",flexDirection:"column",gap:10,width:"100%"}}>
        {["🍖 Juan pagó $18.000","⛽ Nafta $9.200","👑 Romi debe $14.200","✓ Saldado con MP"].map((t,i)=>(
          <div key={i} style={{background:"#1A1A1A",borderRadius:16,padding:"11px 16px",fontSize:13,color:i===3?"#A8FF3E":i===2?"#FF6B6B":"rgba(255,255,255,0.7)",border:`0.5px solid ${i===3?"rgba(168,255,62,0.2)":i===2?"rgba(255,107,107,0.15)":"rgba(255,255,255,0.06)"}`,textAlign:"left",animation:`fadeInUp 0.4s ${i*0.1}s both`}}>{t}</div>
        ))}
      </div>
      <button onClick={()=>setStep(1)} style={{width:"100%",background:"#A8FF3E",border:"none",borderRadius:16,padding:17,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer",marginBottom:12}}>Empezar gratis</button>
      <div style={{fontSize:13,color:"rgba(255,255,255,0.35)",cursor:"pointer"}} onClick={()=>setStep(-1)}>¿Ya tenés cuenta? <span style={{color:"#6B8CFF"}}>Iniciar sesión</span></div>
    </div>
  );

  const slides = [
    { bg:"#0D1A0D", accent:"#A8FF3E", tag:"División inteligente", tagIcon:"🧮", title:"Dividí al toque,\nsin drama", desc:"Agregá un gasto y WhoPays calcula al instante cuánto le toca a cada uno.", visual:<SplitVisual/> },
    { bg:"#1A0D0D", accent:"#FF6B6B", tag:"Social y divertido",   tagIcon:"🏆", title:"El ranking de\nlos que deben",  desc:"Un podio en tiempo real de quién debe más. La presión social hace que la gente pague.", visual:<PodiumVisual/> },
    { bg:"#0D0D1A", accent:"#6B8CFF", tag:"Modo Viaje",           tagIcon:"✈️",  title:"Todo el trip en\nuna pantalla", desc:"Presupuesto, mapa de ruta, gastos por día y quién debe qué.", visual:<MapVisual/> },
  ];
  const s = slides[step - 1];
  return (
    <div style={{display:"flex",flexDirection:"column",minHeight:"100%",background:"#0D0D0D"}}>
      <div style={{height:300,background:s.bg,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>{s.visual}</div>
      <div style={{flex:1,padding:"28px 28px 24px",display:"flex",flexDirection:"column"}}>
        <div style={{display:"inline-flex",alignItems:"center",gap:6,padding:"5px 12px",borderRadius:20,background:`${s.accent}18`,color:s.accent,fontSize:11,fontWeight:500,marginBottom:16,alignSelf:"flex-start"}}>{s.tagIcon} {s.tag}</div>
        <div style={{fontSize:26,fontWeight:500,color:"#fff",letterSpacing:-0.5,marginBottom:10,lineHeight:1.2,whiteSpace:"pre-line"}}>{s.title}</div>
        <div style={{fontSize:14,color:"rgba(255,255,255,0.45)",lineHeight:1.6,flex:1}}>{s.desc}</div>
      </div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 24px 32px"}}>
        <div style={{fontSize:13,color:"rgba(255,255,255,0.3)",cursor:"pointer",padding:"8px 4px"}} onClick={()=>setStep(-1)}>Saltar</div>
        <div style={{display:"flex",gap:6}}>{[1,2,3].map(i=><div key={i} style={{height:6,borderRadius:3,background:i===step?"#A8FF3E":"rgba(255,255,255,0.15)",width:i===step?20:6,transition:"all 0.3s"}}/>)}</div>
        <button onClick={()=>step<3?setStep(step+1):setStep(-1)} style={{background:"#A8FF3E",border:"none",borderRadius:12,padding:"12px 20px",fontSize:14,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}}>
          {step<3?"Siguiente →":"Empezar →"}
        </button>
      </div>
    </div>
  );
}

function SplitVisual() {
  return (
    <svg viewBox="0 0 280 240" width="280" height="240">
      <circle cx="140" cy="110" r="52" fill="rgba(168,255,62,0.08)" stroke="rgba(168,255,62,0.2)" strokeWidth="1"/>
      <circle cx="140" cy="110" r="34" fill="rgba(168,255,62,0.1)" stroke="rgba(168,255,62,0.3)" strokeWidth="1"/>
      <text x="140" y="106" textAnchor="middle" fontSize="20" fill="#A8FF3E" fontWeight="500">$</text>
      <text x="140" y="121" textAnchor="middle" fontSize="10" fill="rgba(168,255,62,0.6)">dividido</text>
      {[["ML","#FF6B6B",140,48],["JP","#6B8CFF",198,76],["SA","#FF9A3C",82,76],["RG","#C46BFF",182,154],["LM","#2A9D8F",98,154]].map(([id,c,x,y])=>(
        <g key={id}><circle cx={x} cy={y} r="16" fill={c} stroke="#0D1A0D" strokeWidth="2"/><text x={x} y={y+4} textAnchor="middle" fontSize="9" fill="#fff" fontWeight="500">{id}</text><line x1={140} y1={110} x2={x} y2={y} stroke="rgba(168,255,62,0.2)" strokeWidth="1" strokeDasharray="4,3"/></g>
      ))}
    </svg>
  );
}

function PodiumVisual() {
  return (
    <svg viewBox="0 0 280 240" width="280" height="240">
      <rect x="80" y="165" width="44" height="55" rx="8" fill="rgba(255,154,60,0.12)" stroke="rgba(255,154,60,0.25)" strokeWidth="0.5"/>
      <rect x="118" y="140" width="46" height="80" rx="8" fill="rgba(255,107,107,0.12)" stroke="rgba(255,107,107,0.25)" strokeWidth="0.5"/>
      <rect x="158" y="185" width="42" height="35" rx="8" fill="rgba(196,107,255,0.12)" stroke="rgba(196,107,255,0.25)" strokeWidth="0.5"/>
      {[["JP","#FF9A3C",102,150],["RG","#FF6B6B",141,122],["LM","#C46BFF",179,170]].map(([id,c,x,y],i)=>(
        <g key={id}><circle cx={x} cy={y} r={i===1?20:16} fill={c} stroke="#1A0D0D" strokeWidth="2"/><text x={x} y={y+4} textAnchor="middle" fontSize={i===1?11:9} fill="#fff" fontWeight="500">{id}</text>{i===1&&<text x={x} y={y-24} textAnchor="middle" fontSize="16">👑</text>}</g>
      ))}
    </svg>
  );
}

function MapVisual() {
  return (
    <svg viewBox="0 0 300 240" width="300" height="240">
      <rect x="20" y="30" width="260" height="160" rx="16" fill="#141C2E" stroke="rgba(107,140,255,0.2)" strokeWidth="0.5"/>
      {[90,140].map(y=><line key={y} x1="20" y1={y} x2="280" y2={y} stroke="rgba(107,140,255,0.07)" strokeWidth="1"/>)}
      {[100,170,230].map(x=><line key={x} x1={x} y1="30" x2={x} y2="190" stroke="rgba(107,140,255,0.07)" strokeWidth="1"/>)}
      <polyline points="50,110 110,110 165,72 225,110 265,110" stroke="#A8FF3E" strokeWidth="2" fill="none" strokeDasharray="6,4" opacity="0.8"/>
      {[["BA","#6B8CFF",50,110,8],["BRC","#A8FF3E",165,72,10],["MZ","#FF9A3C",265,110,8]].map(([id,c,x,y,r])=>(
        <g key={id}><circle cx={x} cy={y} r={r} fill={c} stroke="#141C2E" strokeWidth="2"/><text x={x} y={y+3} textAnchor="middle" fontSize="7" fill={id==="BRC"?"#0D0D0D":"#fff"} fontWeight="500">{id}</text></g>
      ))}
    </svg>
  );
}

function SetupScreen({ onDone }) {
  const [name, setName]           = useState("");
  const [apellido, setApellido]   = useState("");
  const [apellidoLocked, setApellidoLocked] = useState(false);
  const [phone, setPhone]         = useState("");
  const [photo, setPhoto]         = useState(null);
  const [notif, setNotif]         = useState(true);
  const [contacts, setContacts]   = useState(true);
  const fileRef = useRef();

  const handlePhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  };

  return (
    <div style={{display:"flex",flexDirection:"column",padding:"24px 24px 32px",minHeight:"100%",background:"#0D0D0D"}}>
      <div style={{fontSize:28,marginBottom:12}}>👋</div>
      <div style={{fontSize:24,fontWeight:500,color:"#fff",marginBottom:4,letterSpacing:-0.5}}>Creá tu cuenta</div>
      <div style={{fontSize:14,color:"rgba(255,255,255,0.4)",marginBottom:24}}>Tardás 30 segundos, te lo prometemos</div>

      {/* Foto de perfil */}
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",marginBottom:20}}>
        <div onClick={()=>fileRef.current.click()} style={{position:"relative",cursor:"pointer"}}>
          <div style={{width:80,height:80,borderRadius:"50%",background:"#1A1A1A",border:"2px dashed rgba(168,255,62,0.4)",display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden"}}>
            {photo
              ? <img src={photo} alt="perfil" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
              : <span style={{fontSize:32}}>📷</span>
            }
          </div>
          <div style={{position:"absolute",bottom:0,right:0,width:24,height:24,borderRadius:"50%",background:"#A8FF3E",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>✏️</div>
        </div>
        <div style={{fontSize:12,color:"rgba(255,255,255,0.35)",marginTop:8}}>Foto de perfil (desde tu galería)</div>
        <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} style={{display:"none"}}/>
      </div>

      {/* Nombre */}
      <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:10}}>
        <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:3}}>Nombre</div>
        <input value={name} onChange={e=>setName(e.target.value)} placeholder="Ej: Meli" style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%"}}/>
      </div>

      {/* Apellido — se bloquea al salir del campo */}
      <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:10}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3}}>
          <div style={{fontSize:10,color:"rgba(255,255,255,0.3)"}}>Apellido</div>
          {apellidoLocked && <div style={{fontSize:10,color:"rgba(255,107,107,0.6)"}}>🔒 No modificable</div>}
        </div>
        <input
          value={apellido}
          onChange={e=>{ if(!apellidoLocked) setApellido(e.target.value); }}
          onBlur={()=>{ if(apellido.trim()) setApellidoLocked(true); }}
          placeholder="Ej: López"
          readOnly={apellidoLocked}
          style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%",cursor:apellidoLocked?"not-allowed":"text"}}
        />
      </div>

      {/* Teléfono */}
      <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:16}}>
        <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:3}}>Teléfono</div>
        <input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+54 9 11 ..." style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%"}}/>
      </div>

      {[[notif,setNotif,"🔔","Notificaciones","Avisarte cuando te deben o pagás"],[contacts,setContacts,"👥","Contactos","Para agregar amigos fácil"]].map(([val,set,ic,nm,desc])=>(
        <div key={nm} style={{display:"flex",alignItems:"center",gap:12,background:"#1A1A1A",borderRadius:14,padding:"12px 14px",marginBottom:8}}>
          <div style={{width:36,height:36,borderRadius:10,background:"rgba(255,255,255,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>{ic}</div>
          <div style={{flex:1}}><div style={{fontSize:13,color:"#fff",fontWeight:500}}>{nm}</div><div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginTop:1}}>{desc}</div></div>
          <div onClick={()=>set(!val)} style={{width:40,height:22,borderRadius:11,background:val?"#A8FF3E":"rgba(255,255,255,0.1)",position:"relative",cursor:"pointer",transition:"background 0.2s",flexShrink:0}}>
            <div style={{position:"absolute",width:16,height:16,background:"#0D0D0D",borderRadius:"50%",top:3,right:val?3:21,transition:"right 0.2s"}}/>
          </div>
        </div>
      ))}
      <div style={{flex:1,minHeight:16}}/>
      <button onClick={()=>{
        if(!name.trim()) return;
        onDone({ name:name.trim(), apellido:apellido.trim(), phone:phone.trim(), photo, alias:"" });
      }} style={{background:"#A8FF3E",border:"none",borderRadius:16,padding:17,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>🚀 ¡Entrar a WhoPays!</button>
    </div>
  );
}

function Home({ expenses, members, groups, user, onNav, showToast, setShowQR }) {
  const balances = calcBalances(expenses, members);
  const totalSpent = expenses.reduce((s,e)=>s+e.amount,0);
  const recent = [...expenses].reverse().slice(0,3);
  const ranked = [...members].sort((a,b)=>(balances[a.id]||0)-(balances[b.id]||0)).slice(0,3);
  const hasData = expenses.length > 0;
  const groupName = groups[0]?.name || "Mi grupo";

  return (
    <div style={{display:"flex",flexDirection:"column",gap:0,paddingBottom:8}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div style={{fontSize:20,fontWeight:500,color:"#fff",letterSpacing:-0.5}}>Who<span style={{color:"#A8FF3E"}}>Pays</span></div>
        <div style={{display:"flex",alignItems:"center",gap:10}}>
          <div style={{fontSize:20,color:"rgba(255,255,255,0.4)",cursor:"pointer"}} onClick={()=>showToast("Sin notificaciones nuevas 🔔")}>🔔</div>
          {user?.photo
            ? <img src={user.photo} alt="perfil" onClick={()=>onNav("perfil")} style={{width:36,height:36,borderRadius:"50%",objectFit:"cover",cursor:"pointer"}}/>
            : <Avatar id={(user?.name||"?")[0].toUpperCase()} color={user?.color||"#FF6B6B"} size={36} s={{cursor:"pointer"}} onClick={()=>onNav("perfil")}/>
          }
        </div>
      </div>

      {/* Group card */}
      <div style={{margin:"16px 20px 0",background:"linear-gradient(135deg,#A8FF3E,#2AF598)",borderRadius:20,padding:20,position:"relative",overflow:"hidden"}}>
        <div style={{position:"absolute",top:-30,right:-30,width:120,height:120,borderRadius:"50%",background:"rgba(255,255,255,0.15)",pointerEvents:"none"}}/>
        <div style={{fontSize:11,fontWeight:500,color:"rgba(0,0,0,0.45)",textTransform:"uppercase",letterSpacing:0.8,marginBottom:3}}>Grupo activo</div>
        <div style={{fontSize:20,fontWeight:500,color:"#0D0D0D",marginBottom:14}}>{groupName}</div>
        <div style={{display:"flex",marginBottom:14}}>
          {members.slice(0,5).map((m,i)=><div key={m.id} style={{width:30,height:30,borderRadius:"50%",background:m.color,border:"2px solid #A8FF3E",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:500,color:"#fff",marginRight:-8}}>{(m.name||"?")[0]}</div>)}
          {members.length === 0 && <div style={{fontSize:12,color:"rgba(0,0,0,0.5)"}}>Solo vos por ahora</div>}
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-end"}}>
          <div>
            <div style={{fontSize:11,color:"rgba(0,0,0,0.45)",marginBottom:2}}>Total gastado</div>
            <div style={{fontSize:28,fontWeight:500,color:"#0D0D0D",letterSpacing:-1}}>{fmt(totalSpent)}</div>
            <div style={{fontSize:11,color:"rgba(0,0,0,0.45)"}}>entre {members.length} persona{members.length!==1?"s":""}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:6,padding:"6px 12px",borderRadius:20,background:"rgba(0,0,0,0.12)",fontSize:11,color:"rgba(0,0,0,0.55)",fontWeight:500}}>
            <div style={{width:6,height:6,borderRadius:"50%",background:"rgba(0,0,0,0.35)"}}/>Modo Viaje
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,padding:"14px 20px 0"}}>
        {[
          ["#A8FF3E","➕","Agregar gasto",  "Dividir ahora",        ()=>onNav("add")    ],
          ["#6B8CFF","📱","Compartir QR",   "Invitar al grupo",     ()=>setShowQR(true) ],
          ["#C46BFF","💰","Fondo común",    `${fmt(0)} disponible`, ()=>onNav("fondo")  ],
          ["#FF9A3C","💳","Saldar deuda",   "Ver quién debe",       ()=>onNav("ranking")],
        ].map(([color,ic,title,sub,fn])=>(
          <div key={title} onClick={fn} style={{background:"#1A1A1A",borderRadius:16,padding:14,display:"flex",alignItems:"center",gap:10,cursor:"pointer",border:"0.5px solid rgba(255,255,255,0.06)"}}>
            <div style={{width:36,height:36,borderRadius:10,background:`${color}20`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>{ic}</div>
            <div><div style={{fontSize:13,color:"#fff",fontWeight:500}}>{title}</div><div style={{fontSize:11,color:"rgba(255,255,255,0.3)"}}>{sub}</div></div>
          </div>
        ))}
      </div>

      {/* Gastos o estado vacío */}
      <div style={{padding:"16px 20px 0"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <div style={{fontSize:15,fontWeight:500,color:"#fff"}}>Últimos gastos</div>
          {hasData && <div style={{fontSize:13,color:"#A8FF3E",cursor:"pointer"}} onClick={()=>onNav("expenses")}>Ver todos</div>}
        </div>
        {!hasData ? (
          <div style={{background:"#1A1A1A",borderRadius:16,padding:24,textAlign:"center"}}>
            <div style={{fontSize:36,marginBottom:8}}>🧾</div>
            <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:4}}>Sin gastos todavía</div>
            <div style={{fontSize:12,color:"rgba(255,255,255,0.4)",marginBottom:14}}>Agregá el primer gasto del grupo y dividilo al instante</div>
            <div onClick={()=>onNav("add")} style={{background:"#A8FF3E",borderRadius:12,padding:"10px 20px",fontSize:13,fontWeight:500,color:"#0D0D0D",cursor:"pointer",display:"inline-block"}}>➕ Agregar gasto</div>
          </div>
        ) : recent.map(e=>{
          const payer = members.find(m=>m.id===e.paidBy);
          return (
            <div key={e.id} style={{display:"flex",alignItems:"center",gap:12,padding:"11px 14px",background:"#1A1A1A",borderRadius:14,marginBottom:8}}>
              <div style={{width:40,height:40,borderRadius:12,background:"rgba(255,255,255,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>{e.icon}</div>
              <div style={{flex:1}}>
                <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:2}}>{e.desc}</div>
                <div style={{fontSize:12,color:"rgba(255,255,255,0.4)"}}>Pagó <span style={{color:"rgba(255,255,255,0.65)"}}>{payer?.name||"Alguien"}</span></div>
              </div>
              <div style={{textAlign:"right"}}>
                <div style={{fontSize:15,fontWeight:500,color:"#fff"}}>{fmt(e.amount)}</div>
                <div style={{fontSize:11,color:"rgba(255,255,255,0.35)"}}>{fmt(e.amount/e.participants.length)} c/u</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Ranking preview o vacío */}
      {hasData && members.length > 1 && (
        <div style={{padding:"14px 20px 0"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <div style={{fontSize:15,fontWeight:500,color:"#fff"}}>Ranking de deudas 🏆</div>
            <div style={{fontSize:13,color:"#A8FF3E",cursor:"pointer"}} onClick={()=>onNav("ranking")}>Detalle</div>
          </div>
          <div style={{background:"#1A1A1A",borderRadius:16,overflow:"hidden"}}>
            {ranked.map((m,i)=>{
              const b = balances[m.id]||0; const isDebt = b<0;
              return (
                <div key={m.id} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 14px",borderBottom:i<ranked.length-1?"0.5px solid rgba(255,255,255,0.05)":"none",position:"relative"}}>
                  <div style={{position:"absolute",left:0,top:0,bottom:0,width:`${Math.min(100,Math.abs(b)/200)}%`,background:isDebt?"#FF6B6B":"#A8FF3E",opacity:0.06}}/>
                  <div style={{fontSize:12,color:"rgba(255,255,255,0.25)",width:16,textAlign:"center"}}>{i+1}</div>
                  <Avatar id={(m.name||"?")[0]} color={m.color} size={32}/>
                  <div style={{flex:1,fontSize:14,color:"#fff",fontWeight:500}}>{m.name}{m.you?" (vos)":""}</div>
                  <div style={{fontSize:14,fontWeight:500,color:isDebt?"#FF6B6B":"#A8FF3E"}}>{isDebt?"-":"+"} {fmt(b)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div style={{margin:"14px 20px 0",background:"#A8FF3E",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}} onClick={()=>onNav("add")}>
        ➕ Agregar gasto
      </div>
    </div>
  );
}

function AddExpense({ members, user, onSave, onBack }) {
  const [amount, setAmount]   = useState("");
  const [amountError, setAmountError] = useState("");
  const [desc, setDesc]       = useState("");
  const [cat, setCat]         = useState(CATEGORIES[0]);
  const [paidBy, setPaidBy]   = useState(user?.id || (members[0]?.id || ""));
  const [included, setIncluded] = useState(()=>{ const m={}; members.forEach(mb=>m[mb.id]=!mb.you); return m; });

  // Auto-excluir al pagador cuando cambia
  const handlePaidByChange = (newPayer) => {
    setPaidBy(newPayer);
    setIncluded(prev => ({ ...prev, [newPayer]: false }));
  };

  // Solo números enteros positivos
  const handleAmountChange = (e) => {
    const val = e.target.value.replace(/[^0-9]/g, "");
    setAmount(val);
    if (val === "" || parseInt(val) === 0) {
      setAmountError("El monto debe ser mayor a $0");
    } else {
      setAmountError("");
    }
  };

  const total = parseInt(amount) || 0;
  const count = Object.values(included).filter(Boolean).length;
  const share = count > 0 ? Math.round(total / count) : 0;

  const handleSave = () => {
    if (!desc) return;
    if (total <= 0) { setAmountError("El monto debe ser mayor a $0"); return; }
    onSave({ desc, icon:cat.icon, amount:total, paidBy, participants:Object.keys(included).filter(k=>included[k]), category:cat.label, date:new Date().toISOString().slice(0,10) });
  };

  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Nuevo gasto</div>
        <button onClick={handleSave} style={{padding:"8px 16px",borderRadius:20,background:"#A8FF3E",color:"#0D0D0D",fontSize:13,fontWeight:500,cursor:"pointer",border:"none"}}>Guardar</button>
      </div>

      {/* Monto */}
      <div style={{textAlign:"center",padding:"28px 20px 4px"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.35)",textTransform:"uppercase",letterSpacing:0.6,marginBottom:8}}>¿Cuánto gastaron?</div>
        <div style={{display:"flex",alignItems:"baseline",justifyContent:"center",gap:4}}>
          <span style={{fontSize:28,fontWeight:500,color:"rgba(255,255,255,0.3)"}}>$</span>
          <input
            value={amount}
            onChange={handleAmountChange}
            placeholder="0"
            inputMode="numeric"
            style={{fontSize:52,fontWeight:500,color:amountError?"#FF6B6B":"#fff",letterSpacing:-2,background:"transparent",border:"none",outline:"none",width:200,textAlign:"center",caretColor:"#A8FF3E"}}
          />
        </div>
        <div style={{width:80,height:2,background:amountError?"#FF6B6B":"#A8FF3E",borderRadius:2,margin:"8px auto 0",transition:"background 0.2s"}}/>
        {amountError && (
          <div style={{fontSize:12,color:"#FF6B6B",marginTop:8,animation:"fadeInUp 0.2s ease"}}>
            ⚠️ {amountError}
          </div>
        )}
      </div>

      <div style={{display:"flex",gap:8,overflowX:"auto",padding:"14px 20px 4px",scrollbarWidth:"none"}}>
        {CATEGORIES.map(c=>(
          <div key={c.label} onClick={()=>setCat(c)} style={{display:"flex",alignItems:"center",gap:6,padding:"8px 14px",borderRadius:20,whiteSpace:"nowrap",fontSize:13,cursor:"pointer",flexShrink:0,border:`0.5px solid ${cat.label===c.label?"rgba(168,255,62,0.3)":"rgba(255,255,255,0.1)"}`,background:cat.label===c.label?"rgba(168,255,62,0.12)":"#1A1A1A",color:cat.label===c.label?"#A8FF3E":"rgba(255,255,255,0.5)"}}>
            {c.icon} {c.label}
          </div>
        ))}
      </div>

      <div style={{padding:"12px 20px 0",display:"flex",flexDirection:"column",gap:10}}>
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"13px 16px",display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:18,color:"rgba(255,255,255,0.3)",flexShrink:0}}>📝</span>
          <div style={{flex:1}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:2}}>Descripción</div>
            <input type="text" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Ej: Asado del sábado" style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%"}}/>
          </div>
        </div>
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"13px 16px",display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:18,color:"rgba(255,255,255,0.3)",flexShrink:0}}>👤</span>
          <div style={{flex:1}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:2}}>¿Quién pagó? — se excluye automáticamente de la división</div>
            <select value={paidBy} onChange={e=>handlePaidByChange(e.target.value)} style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%",cursor:"pointer"}}>
              {members.map(m=><option key={m.id} value={m.id} style={{background:"#1A1A1A"}}>{m.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div style={{padding:"14px 20px 0"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <div style={{fontSize:14,fontWeight:500,color:"#fff"}}>¿Cómo dividimos?</div>
          <div style={{fontSize:12,color:"rgba(255,255,255,0.35)"}}>División igual</div>
        </div>
        {members.map(m=>{
          const isPayer = m.id === paidBy;
          const on = included[m.id];
          return (
            <div key={m.id} style={{display:"flex",alignItems:"center",gap:12,background:"#1A1A1A",borderRadius:14,padding:"11px 14px",marginBottom:8,opacity:on?1:0.4,position:"relative",overflow:"hidden"}}>
              {isPayer && <div style={{position:"absolute",inset:0,background:"rgba(168,255,62,0.04)",pointerEvents:"none"}}/>}
              <Avatar id={m.id} color={m.color} size={34}/>
              <div style={{flex:1}}>
                <div style={{fontSize:14,color:"#fff",fontWeight:500}}>{m.name}{m.you?" (vos)":""}</div>
                {isPayer && <div style={{fontSize:10,color:"#A8FF3E",marginTop:1}}>Pagó todo — excluido</div>}
              </div>
              <div style={{fontSize:13,fontWeight:500,color:"#A8FF3E",minWidth:60,textAlign:"right"}}>{on?fmt(share):"—"}</div>
              <div
                onClick={()=>{ if(isPayer) return; setIncluded(p=>({...p,[m.id]:!p[m.id]})); }}
                style={{width:22,height:22,borderRadius:6,border:`0.5px solid ${isPayer?"rgba(168,255,62,0.3)":on?"#A8FF3E":"rgba(255,255,255,0.2)"}`,background:isPayer?"rgba(168,255,62,0.1)":on?"#A8FF3E":"transparent",display:"flex",alignItems:"center",justifyContent:"center",cursor:isPayer?"default":"pointer",fontSize:12,color:"#0D0D0D"}}
              >
                {isPayer?"✕":on?"✓":""}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{margin:"12px 20px 0",background:"#1A1A1A",borderRadius:14,padding:"13px 16px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <div style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>{count} persona{count!==1?"s":""} incluida{count!==1?"s":""}</div>
        <div style={{fontSize:13,fontWeight:500,color:"#A8FF3E"}}>{fmt(share)} por persona</div>
      </div>
      <div style={{margin:"10px 20px 0",background:total>0?"#A8FF3E":"rgba(168,255,62,0.3)",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:total>0?"pointer":"not-allowed",transition:"background 0.2s"}} onClick={handleSave}>
        ✓ Confirmar y dividir
      </div>
    </div>
  );
}

function Confirmation({ expense, members, onBack, onAnother, showToast, setWAReminderTarget }) {
  const payer = members.find(m=>m.id===expense.paidBy);
  const share = Math.round(expense.amount/expense.participants.length);
  const debtors = expense.participants.filter(p=>p!==expense.paidBy);
  const [alias, setAlias]     = useState("");
  const [payQR, setPayQR]     = useState(null);
  const [editingPayInfo, setEditingPayInfo] = useState(false);
  const qrFileRef = useRef();

  const handleQRUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setPayQR(ev.target.result); setEditingPayInfo(false); };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Gasto guardado</div>
        <div style={{width:36}}/>
      </div>

      {/* Success */}
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"24px 20px 16px",textAlign:"center"}}>
        <div style={{width:80,height:80,borderRadius:"50%",background:"rgba(168,255,62,0.12)",border:"2px solid #A8FF3E",display:"flex",alignItems:"center",justifyContent:"center",marginBottom:16,fontSize:36}}>✓</div>
        <div style={{fontSize:22,fontWeight:500,color:"#fff",marginBottom:4,letterSpacing:-0.5}}>¡Listo, dividido!</div>
        <div style={{fontSize:14,color:"rgba(255,255,255,0.4)"}}>Bariloche 2025 fue notificado</div>
      </div>

      {/* Receipt */}
      <div style={{margin:"0 20px 12px",background:"#1A1A1A",borderRadius:20,overflow:"hidden"}}>
        <div style={{padding:"16px 18px 14px",borderBottom:"0.5px solid rgba(255,255,255,0.06)",display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
          <div>
            <div style={{fontSize:28,marginBottom:6}}>{expense.icon}</div>
            <div style={{fontSize:16,fontWeight:500,color:"#fff",marginBottom:2}}>{expense.desc}</div>
            <div style={{fontSize:12,color:"rgba(255,255,255,0.35)"}}>Bariloche 2025 · hoy</div>
          </div>
          <div style={{textAlign:"right"}}>
            <div style={{fontSize:24,fontWeight:500,color:"#fff"}}>{fmt(expense.amount)}</div>
            <div style={{fontSize:11,color:"#A8FF3E"}}>{fmt(share)} por persona</div>
          </div>
        </div>
        {[["Pagó",payer?.name],["División","Partes iguales · "+expense.participants.length+" personas"],["Categoría",expense.icon+" "+expense.category]].map(([k,v])=>(
          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"9px 18px",borderBottom:"0.5px solid rgba(255,255,255,0.04)",fontSize:13}}>
            <span style={{color:"rgba(255,255,255,0.4)"}}>{k}</span>
            <span style={{color:"#fff",fontWeight:500}}>{v}</span>
          </div>
        ))}
      </div>

      {/* ── SECCIÓN: Datos de pago del pagador ── */}
      <div style={{margin:"0 20px 12px"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:8,textTransform:"uppercase",letterSpacing:0.6}}>
          💳 Cómo transferirle a {payer?.name}
        </div>
        <div style={{background:"#1A1A1A",borderRadius:16,padding:16}}>
          {/* Alias */}
          <div style={{marginBottom:12}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.35)",marginBottom:6}}>Alias de Mercado Pago / CBU</div>
            {editingPayInfo || !alias ? (
              <div style={{display:"flex",gap:8,alignItems:"center"}}>
                <input
                  value={alias}
                  onChange={e=>setAlias(e.target.value)}
                  placeholder="Ej: meli.lopez.mp"
                  style={{flex:1,fontSize:14,color:"#fff",background:"#0D0D0D",border:"0.5px solid rgba(255,255,255,0.15)",borderRadius:10,padding:"10px 12px",outline:"none"}}
                />
                {alias && <div onClick={()=>setEditingPayInfo(false)} style={{padding:"10px 14px",background:"#A8FF3E",borderRadius:10,fontSize:12,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}}>Guardar</div>}
              </div>
            ) : (
              <div style={{display:"flex",alignItems:"center",gap:8,background:"rgba(168,255,62,0.08)",border:"0.5px solid rgba(168,255,62,0.2)",borderRadius:12,padding:"11px 14px"}}>
                <div style={{flex:1,fontSize:14,fontWeight:500,color:"#A8FF3E"}}>{alias}</div>
                <div onClick={()=>{ navigator.clipboard.writeText(alias); showToast("Alias copiado 📋"); }} style={{fontSize:12,color:"rgba(255,255,255,0.4)",cursor:"pointer"}}>Copiar</div>
                <div onClick={()=>setEditingPayInfo(true)} style={{fontSize:12,color:"rgba(255,255,255,0.3)",cursor:"pointer"}}>✏️</div>
              </div>
            )}
          </div>

          {/* QR */}
          <div style={{borderTop:"0.5px solid rgba(255,255,255,0.06)",paddingTop:12}}>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.35)",marginBottom:8}}>QR de pago (subí tu QR de MP)</div>
            {payQR ? (
              <div style={{display:"flex",gap:12,alignItems:"center"}}>
                <img src={payQR} alt="QR pago" style={{width:80,height:80,borderRadius:12,objectFit:"cover",border:"0.5px solid rgba(255,255,255,0.1)"}}/>
                <div>
                  <div style={{fontSize:13,color:"#fff",fontWeight:500,marginBottom:4}}>QR listo para compartir</div>
                  <div style={{fontSize:11,color:"rgba(255,255,255,0.35)",marginBottom:8}}>Los deudores lo escanean con MP</div>
                  <div onClick={()=>qrFileRef.current.click()} style={{fontSize:12,color:"#6B8CFF",cursor:"pointer"}}>Cambiar QR</div>
                </div>
              </div>
            ) : (
              <div onClick={()=>qrFileRef.current.click()} style={{display:"flex",alignItems:"center",gap:10,background:"rgba(107,140,255,0.08)",border:"1px dashed rgba(107,140,255,0.3)",borderRadius:12,padding:"12px 14px",cursor:"pointer"}}>
                <span style={{fontSize:24}}>📤</span>
                <div>
                  <div style={{fontSize:13,color:"#6B8CFF",fontWeight:500}}>Subir QR de Mercado Pago</div>
                  <div style={{fontSize:11,color:"rgba(255,255,255,0.3)"}}>Todos los deudores lo verán acá</div>
                </div>
              </div>
            )}
            <input ref={qrFileRef} type="file" accept="image/*" onChange={handleQRUpload} style={{display:"none"}}/>
          </div>
        </div>
      </div>

      {/* Deudores */}
      <div style={{padding:"0 20px"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:10,textTransform:"uppercase",letterSpacing:0.6}}>Quién le debe a {payer?.name}</div>
        {debtors.slice(0,4).map(pid=>{
          const m = members.find(x=>x.id===pid);
          return (
            <div key={pid} style={{display:"flex",alignItems:"center",gap:10,background:"#1A1A1A",borderRadius:14,padding:"11px 14px",marginBottom:8}}>
              <Avatar id={m.id} color={m.color} size={34}/>
              <div style={{flex:1}}><div style={{fontSize:14,color:"#fff",fontWeight:500}}>{m.name}</div></div>
              <div style={{fontSize:14,fontWeight:500,color:"#FF6B6B"}}>{fmt(share)}</div>
              <div onClick={()=>setWAReminderTarget({debtor:m, creditor:payer, amount:share})} style={{width:30,height:30,borderRadius:8,background:"rgba(37,211,102,0.1)",border:"0.5px solid rgba(37,211,102,0.2)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:14}}>💬</div>
            </div>
          );
        })}
      </div>

      <div style={{display:"flex",gap:10,margin:"12px 20px 0"}}>
        <div onClick={onAnother} style={{flex:1,background:"#A8FF3E",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}}>➕ Agregar otro</div>
        <div onClick={onBack} style={{flex:1,background:"#1A1A1A",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"rgba(255,255,255,0.6)",cursor:"pointer",border:"0.5px solid rgba(255,255,255,0.08)"}}>🏠 Inicio</div>
      </div>
    </div>
  );
}

function Ranking({ members, expenses, onBack, showToast, setWAReminderTarget, setMPTarget }) {
  const [expanded, setExpanded] = useState(null);
  const [tab, setTab] = useState("todos");
  const balances = calcBalances(expenses, members);
  const sorted = [...members].sort((a,b)=>balances[a.id]-balances[b.id]);
  const totalDebt = sorted.filter(m=>balances[m.id]<0).reduce((s,m)=>s+Math.abs(balances[m.id]),0);
  const totalSpent = expenses.reduce((s,e)=>s+e.amount,0);
  const pct = Math.round((totalSpent-totalDebt)/totalSpent*100);
  const visible = sorted.filter(m=>tab==="deben"?balances[m.id]<0:tab==="debo"?balances[m.id]>=0:true);
  const top3 = sorted.slice(0,3);
  const youMember = members.find(m=>m.you);

  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Ranking de deudas 🏆</div>
        <div style={{width:36}}/>
      </div>
      <div style={{display:"flex",alignItems:"flex-end",justifyContent:"center",gap:12,padding:"24px 20px 16px"}}>
        {[top3[1],top3[0],top3[2]].map((m,i)=>m&&(
          <div key={m.id} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:8,flex:1}}>
            <div style={{position:"relative"}}>
              <Avatar id={m.id} color={m.color} size={i===1?52:44}/>
              {i===1&&<div style={{position:"absolute",top:-18,left:"50%",transform:"translateX(-50%)",fontSize:16}}>👑</div>}
            </div>
            <div style={{fontSize:11,color:"rgba(255,255,255,0.6)",textAlign:"center"}}>{m.name.split(" ")[0]}</div>
            <div style={{fontSize:12,fontWeight:500,color:m.color,textAlign:"center"}}>{fmt(balances[m.id])}</div>
            <div style={{width:"100%",borderRadius:"10px 10px 0 0",background:`${m.color}18`,border:`0.5px solid ${m.color}30`,height:i===1?80:i===0?60:44,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,fontWeight:500,color:`${m.color}40`}}>{i===1?1:i===0?2:3}</div>
          </div>
        ))}
      </div>
      <div style={{margin:"0 20px 14px",background:"#1A1A1A",borderRadius:16,padding:"14px 16px"}}>
        <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>Deuda pendiente</span><span style={{fontSize:13,fontWeight:500,color:"#fff"}}>{fmt(totalDebt)}</span></div>
        <div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}><span style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>Saldado</span><span style={{fontSize:13,fontWeight:500,color:"#A8FF3E"}}>{pct}%</span></div>
        <div style={{height:6,background:"rgba(255,255,255,0.08)",borderRadius:3,overflow:"hidden"}}><div style={{height:"100%",background:"linear-gradient(90deg,#A8FF3E,#2AF598)",borderRadius:3,width:`${pct}%`}}/></div>
      </div>
      <div style={{display:"flex",gap:6,padding:"0 20px",marginBottom:14}}>
        {["todos","deben","debo"].map(t=>(
          <div key={t} onClick={()=>setTab(t)} style={{padding:"8px 16px",borderRadius:20,fontSize:13,cursor:"pointer",border:`0.5px solid ${tab===t?"rgba(168,255,62,0.3)":"rgba(255,255,255,0.1)"}`,background:tab===t?"rgba(168,255,62,0.12)":"#1A1A1A",color:tab===t?"#A8FF3E":"rgba(255,255,255,0.4)"}}>
            {t.charAt(0).toUpperCase()+t.slice(1)}
          </div>
        ))}
      </div>
      <div style={{padding:"0 20px",display:"flex",flexDirection:"column",gap:8}}>
        {visible.map((m,i)=>{
          const b=balances[m.id]; const isDebt=b<0; const isOpen=expanded===m.id;
          return (
            <div key={m.id} style={{background:"#1A1A1A",borderRadius:16,overflow:"hidden",border:`0.5px solid ${isOpen?(isDebt?"rgba(255,107,107,0.2)":"rgba(168,255,62,0.2)"):"rgba(255,255,255,0.04)"}`}}>
              <div onClick={()=>setExpanded(isOpen?null:m.id)} style={{display:"flex",alignItems:"center",gap:12,padding:"12px 14px",position:"relative",overflow:"hidden",cursor:"pointer"}}>
                <div style={{position:"absolute",left:0,top:0,bottom:0,width:`${Math.min(100,Math.abs(b)/200)}%`,background:isDebt?"#FF6B6B":"#A8FF3E",opacity:0.06}}/>
                <div style={{fontSize:12,color:"rgba(255,255,255,0.25)",width:18,textAlign:"center",fontWeight:500}}>{i+1}</div>
                <Avatar id={m.id} color={m.color} size={38}/>
                <div style={{flex:1}}>
                  <div style={{fontSize:14,color:"#fff",fontWeight:500}}>{m.name}{m.you?" (vos)":""}</div>
                  <div style={{fontSize:11,color:"rgba(255,255,255,0.3)"}}>{isDebt?"debe a varias personas":"le deben"}</div>
                </div>
                <div style={{textAlign:"right",marginRight:6}}>
                  <div style={{fontSize:15,fontWeight:500,color:isDebt?"#FF6B6B":"#A8FF3E"}}>{isDebt?"-":"+"} {fmt(b)}</div>
                  <div style={{fontSize:10,padding:"2px 8px",borderRadius:20,background:isDebt?"rgba(255,107,107,0.12)":"rgba(168,255,62,0.1)",color:isDebt?"#FF6B6B":"#A8FF3E",marginTop:3,display:"inline-block"}}>{isDebt?"Pendiente":"A favor"}</div>
                </div>
                <div style={{fontSize:14,color:"rgba(255,255,255,0.3)",transform:isOpen?"rotate(180deg)":"none",transition:"transform 0.2s"}}>▾</div>
              </div>
              {isOpen&&(
                <div style={{padding:"0 14px 14px",borderTop:"0.5px solid rgba(255,255,255,0.05)"}}>
                  <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",margin:"10px 0 8px",textTransform:"uppercase",letterSpacing:0.6}}>Gastos relacionados</div>
                  {expenses.filter(e=>e.participants.includes(m.id)&&e.paidBy!==m.id).slice(0,3).map(e=>(
                    <div key={e.id} style={{display:"flex",justifyContent:"space-between",padding:"7px 0",borderBottom:"0.5px solid rgba(255,255,255,0.04)",fontSize:13}}>
                      <span style={{color:"rgba(255,255,255,0.5)"}}>{e.icon} {e.desc}</span>
                      <span style={{fontWeight:500,color:"#fff"}}>{fmt(e.amount/e.participants.length)}</span>
                    </div>
                  ))}
                  <div style={{display:"flex",gap:8,marginTop:12}}>
                    <div onClick={()=>setWAReminderTarget({debtor:m, creditor:youMember, amount:Math.abs(b)})} style={{flex:1,padding:10,borderRadius:12,background:"rgba(37,211,102,0.1)",color:"#25D366",fontSize:12,fontWeight:500,display:"flex",alignItems:"center",justifyContent:"center",gap:6,cursor:"pointer",border:"0.5px solid rgba(37,211,102,0.2)"}}>💬 WhatsApp</div>
                    <div onClick={()=>setMPTarget({debtor:m, creditor:youMember, amount:Math.abs(b)})} style={{flex:1,padding:10,borderRadius:12,background:"rgba(0,158,227,0.1)",color:"#009EE3",fontSize:12,fontWeight:500,display:"flex",alignItems:"center",justifyContent:"center",gap:6,cursor:"pointer",border:"0.5px solid rgba(0,158,227,0.2)"}}>💳 Mercado Pago</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{margin:"14px 20px 0",background:"#A8FF3E",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}} onClick={()=>showToast("Calculando la ruta óptima de pagos 🧮")}>
        ✨ Saldar todo de una vez
      </div>
    </div>
  );
}

function ModoViaje({ expenses, members, onBack, onAddExpense }) {
  const [activeDay, setActiveDay] = useState(2);
  const days = [{num:24,label:"Vie",spent:18000,color:"#6B8CFF"},{num:25,label:"Sáb",spent:22000,color:"#FF9A3C"},{num:26,label:"Hoy",spent:18000,color:"#A8FF3E"},{num:27,label:"Lun",spent:26000,color:"#FF6B6B"},{num:28,label:"Mar",spent:0,color:"rgba(255,255,255,0.2)"},{num:29,label:"Mié",spent:0,color:"rgba(255,255,255,0.2)"}];
  const total = expenses.reduce((s,e)=>s+e.amount,0);
  const budget = 121000; const pct = Math.round(total/budget*100);
  const balances = calcBalances(expenses, members);
  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 14px"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{textAlign:"center"}}><div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Bariloche 2025 🏔️</div><div style={{fontSize:11,color:"rgba(255,255,255,0.3)"}}>24 may — 31 may · 7 días</div></div>
        <div style={{display:"flex",alignItems:"center",gap:6,padding:"7px 12px",borderRadius:20,background:"rgba(107,140,255,0.15)",border:"0.5px solid rgba(107,140,255,0.3)",fontSize:12,color:"#6B8CFF",fontWeight:500}}>
          <div style={{width:6,height:6,borderRadius:"50%",background:"#6B8CFF"}}/>Viaje
        </div>
      </div>
      <div style={{margin:"0 20px 14px",borderRadius:20,overflow:"hidden",height:155,background:"#141C2E",border:"0.5px solid rgba(255,255,255,0.08)",position:"relative"}}>
        <svg style={{position:"absolute",inset:0,width:"100%",height:"100%"}} viewBox="0 0 350 155" preserveAspectRatio="none">
          <polyline points="40,78 120,78 175,52 240,78 310,78" stroke="#A8FF3E" strokeWidth="2" fill="none" strokeDasharray="6,4" opacity="0.75"/>
          {[["BA","#6B8CFF",40,78,7],["BRC","#A8FF3E",175,52,10],["MZ","#FF9A3C",310,78,7]].map(([id,c,x,y,r])=>(
            <g key={id}><circle cx={x} cy={y} r={r} fill={c} stroke="#141C2E" strokeWidth="2"/><text x={x} y={y+3} textAnchor="middle" fontSize="7" fill={id==="BRC"?"#0D0D0D":"#fff"} fontWeight="bold">{id}</text></g>
          ))}
        </svg>
        <div style={{position:"absolute",bottom:10,left:10,right:10,display:"flex",justifyContent:"space-between"}}>
          {[["Distancia","1.642 km"],["Días restantes","3 días"]].map(([l,v])=>(
            <div key={l} style={{background:"rgba(13,13,13,0.85)",borderRadius:10,padding:"8px 12px"}}>
              <div style={{fontSize:9,color:"rgba(255,255,255,0.35)",textTransform:"uppercase",letterSpacing:0.5}}>{l}</div>
              <div style={{fontSize:13,fontWeight:500,color:"#fff"}}>{v}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{margin:"0 20px 14px",background:"#1A1A1A",borderRadius:20,padding:18,display:"flex",alignItems:"center",gap:16}}>
        <div style={{position:"relative",width:80,height:80,flexShrink:0}}>
          <svg viewBox="0 0 80 80" width="80" height="80">
            <circle cx="40" cy="40" r="32" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="7"/>
            <circle cx="40" cy="40" r="32" fill="none" stroke="#FF6B6B" strokeWidth="7" strokeDasharray="201" strokeDashoffset={201*(1-pct/100)} strokeLinecap="round" transform="rotate(-90 40 40)"/>
          </svg>
          <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
            <div style={{fontSize:17,fontWeight:500,color:"#fff"}}>{pct}%</div>
            <div style={{fontSize:9,color:"rgba(255,255,255,0.35)"}}>usado</div>
          </div>
        </div>
        <div style={{flex:1}}>
          <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>Presupuesto del viaje</div>
          {[["Gastado",fmt(total),"#FF6B6B"],["Disponible",fmt(budget-total),"#A8FF3E"],["Total",fmt(budget),"#fff"]].map(([l,v,c])=>(
            <div key={l} style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
              <span style={{fontSize:12,color:"rgba(255,255,255,0.4)"}}>{l}</span>
              <span style={{fontSize:12,fontWeight:500,color:c}}>{v}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{padding:"0 20px",marginBottom:14}}>
        <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>Gastos por día</div>
        <div style={{display:"flex",gap:8,overflowX:"auto",scrollbarWidth:"none",paddingBottom:4}}>
          {days.map((d,i)=>(
            <div key={d.num} onClick={()=>setActiveDay(i)} style={{flexShrink:0,borderRadius:14,padding:"10px 14px",minWidth:76,background:activeDay===i?"rgba(168,255,62,0.1)":"#1A1A1A",border:`0.5px solid ${activeDay===i?"rgba(168,255,62,0.25)":"rgba(255,255,255,0.06)"}`,cursor:"pointer",opacity:d.spent===0?0.4:1}}>
              <div style={{fontSize:18,fontWeight:500,color:"#fff"}}>{d.num}</div>
              <div style={{fontSize:10,color:activeDay===i?"#A8FF3E":"rgba(255,255,255,0.35)",textTransform:"uppercase",letterSpacing:0.5}}>{d.label}</div>
              <div style={{fontSize:11,fontWeight:500,color:d.color,marginTop:3}}>{d.spent>0?"$"+Math.round(d.spent/1000)+"k":"—"}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{padding:"0 20px",marginBottom:14}}>
        <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>Hoy · domingo 26</div>
        {expenses.filter(e=>e.date==="2025-05-26").map(e=>{
          const payer=members.find(m=>m.id===e.paidBy);
          return (
            <div key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"11px 14px",background:"#1A1A1A",borderRadius:14,marginBottom:8}}>
              <div style={{width:38,height:38,borderRadius:12,background:"rgba(255,255,255,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>{e.icon}</div>
              <div style={{flex:1}}><div style={{fontSize:13,fontWeight:500,color:"#fff",marginBottom:1}}>{e.desc}</div><div style={{fontSize:11,color:"rgba(255,255,255,0.35)"}}>Pagó {payer?.name}</div></div>
              <div style={{textAlign:"right"}}><div style={{fontSize:14,fontWeight:500,color:"#fff"}}>{fmt(e.amount)}</div><div style={{fontSize:10,color:"rgba(255,255,255,0.3)"}}>{fmt(e.amount/e.participants.length)} c/u</div></div>
            </div>
          );
        })}
      </div>
      <div style={{padding:"0 20px",marginBottom:14}}>
        <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:10}}>El grupo</div>
        <div style={{display:"flex",gap:10}}>
          {members.slice(0,5).map(m=>{const b=balances[m.id];return(
            <div key={m.id} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4}}>
              <div style={{position:"relative"}}><Avatar id={m.id} color={m.color} size={40}/><div style={{position:"absolute",bottom:0,right:0,width:12,height:12,borderRadius:"50%",background:b>=0?"#A8FF3E":"#FF6B6B",border:"2px solid #0D0D0D"}}/></div>
              <div style={{fontSize:10,color:"rgba(255,255,255,0.4)"}}>{m.name.split(" ")[0]}</div>
              <div style={{fontSize:10,fontWeight:500,color:b>=0?"#A8FF3E":"#FF6B6B"}}>{b>=0?"+":"-"}{Math.round(Math.abs(b)/1000)}k</div>
            </div>
          );})}
        </div>
      </div>
      <div style={{margin:"0 20px",background:"#A8FF3E",borderRadius:16,padding:16,display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:15,fontWeight:500,color:"#0D0D0D",cursor:"pointer"}} onClick={onAddExpense}>
        ➕ Agregar gasto del día
      </div>
    </div>
  );
}

// ─── SCREEN: PERFIL ──────────────────────────────────────────────────────────
function ProfileScreen({ user, setUser, onBack, showToast, onLogout }) {
  const fileRef = useRef();
  const [photo, setPhoto]       = useState(user?.photo || null);
  const [name, setName]         = useState(user?.name || "");
  const [apellido]              = useState(user?.apellido || "");
  const [phone, setPhone]       = useState(user?.phone || "");
  const [alias, setAlias]       = useState(user?.alias || "");
  const [editing, setEditing]   = useState(false);
  const [notif, setNotif]       = useState(true);
  const [darkMode, setDarkMode] = useState(true);

  const handlePhoto = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => setPhoto(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    setEditing(false);
    setUser({ ...user, name, phone, alias, photo });
    showToast("✅ Perfil actualizado");
  };

  const totalGastos = 5;
  const totalPagado = 92600;

  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      {/* Header */}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 0"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Mi perfil</div>
        <div onClick={()=>editing?handleSave():setEditing(true)} style={{padding:"8px 16px",borderRadius:20,background:editing?"#A8FF3E":"#1A1A1A",color:editing?"#0D0D0D":"rgba(255,255,255,0.6)",fontSize:13,fontWeight:500,cursor:"pointer",border:"0.5px solid rgba(255,255,255,0.08)"}}>
          {editing ? "Guardar" : "Editar"}
        </div>
      </div>

      {/* Avatar hero */}
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",padding:"24px 20px 20px"}}>
        <div onClick={editing?()=>fileRef.current.click():undefined} style={{position:"relative",cursor:editing?"pointer":"default",marginBottom:12}}>
          <div style={{width:90,height:90,borderRadius:"50%",background:"#1A1A1A",border:`2px solid ${editing?"rgba(168,255,62,0.5)":"rgba(255,255,255,0.1)"}`,display:"flex",alignItems:"center",justifyContent:"center",overflow:"hidden",transition:"border 0.2s"}}>
            {photo
              ? <img src={photo} alt="perfil" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
              : <span style={{fontSize:40}}>👤</span>
            }
          </div>
          {editing && (
            <div style={{position:"absolute",bottom:0,right:0,width:28,height:28,borderRadius:"50%",background:"#A8FF3E",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}}>📷</div>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} style={{display:"none"}}/>
        <div style={{fontSize:20,fontWeight:500,color:"#fff",marginBottom:2}}>{name} {apellido}</div>
        <div style={{fontSize:13,color:"rgba(255,255,255,0.4)"}}>{phone}</div>

        {/* Stats rápidas */}
        <div style={{display:"flex",gap:16,marginTop:16}}>
          {[["💸","Gastos",totalGastos],["✅","Pagado",fmt(totalPagado)],["🏆","Grupos","3"]].map(([ic,lbl,val])=>(
            <div key={lbl} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:2,background:"#1A1A1A",borderRadius:14,padding:"10px 16px",minWidth:80}}>
              <div style={{fontSize:18}}>{ic}</div>
              <div style={{fontSize:15,fontWeight:500,color:"#fff"}}>{val}</div>
              <div style={{fontSize:10,color:"rgba(255,255,255,0.35)"}}>{lbl}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Datos personales */}
      <div style={{padding:"0 20px 0"}}>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:10,textTransform:"uppercase",letterSpacing:0.6}}>Datos personales</div>

        {/* Nombre */}
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 16px",marginBottom:8,display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:16,flexShrink:0}}>👤</span>
          <div style={{flex:1}}>
            <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:2}}>Nombre</div>
            <input value={name} onChange={e=>editing&&setName(e.target.value)} readOnly={!editing}
              style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%",cursor:editing?"text":"default"}}/>
          </div>
          {editing && <span style={{fontSize:14}}>✏️</span>}
        </div>

        {/* Apellido bloqueado */}
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 16px",marginBottom:8,display:"flex",alignItems:"center",gap:12,opacity:0.6}}>
          <span style={{fontSize:16,flexShrink:0}}>🔒</span>
          <div style={{flex:1}}>
            <div style={{display:"flex",justifyContent:"space-between"}}>
              <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:2}}>Apellido</div>
              <div style={{fontSize:10,color:"rgba(255,107,107,0.6)"}}>No modificable</div>
            </div>
            <div style={{fontSize:14,color:"rgba(255,255,255,0.6)"}}>{apellido}</div>
          </div>
        </div>

        {/* Teléfono */}
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 16px",marginBottom:8,display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:16,flexShrink:0}}>📱</span>
          <div style={{flex:1}}>
            <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:2}}>Teléfono</div>
            <input value={phone} onChange={e=>editing&&setPhone(e.target.value)} readOnly={!editing}
              style={{fontSize:14,color:"#fff",background:"transparent",border:"none",outline:"none",width:"100%",cursor:editing?"text":"default"}}/>
          </div>
          {editing && <span style={{fontSize:14}}>✏️</span>}
        </div>

        {/* Alias MP */}
        <div style={{background:"#1A1A1A",borderRadius:14,padding:"12px 16px",marginBottom:16,display:"flex",alignItems:"center",gap:12}}>
          <span style={{fontSize:16,flexShrink:0}}>💳</span>
          <div style={{flex:1}}>
            <div style={{fontSize:10,color:"rgba(255,255,255,0.3)",marginBottom:2}}>Alias Mercado Pago / CBU</div>
            <input value={alias} onChange={e=>editing&&setAlias(e.target.value)} readOnly={!editing}
              placeholder="tu.alias.mp"
              style={{fontSize:14,color:alias?"#A8FF3E":"rgba(255,255,255,0.3)",background:"transparent",border:"none",outline:"none",width:"100%",cursor:editing?"text":"default"}}/>
          </div>
          {!editing && alias && <div onClick={()=>{navigator.clipboard.writeText(alias);showToast("Alias copiado 📋");}} style={{fontSize:11,color:"rgba(255,255,255,0.35)",cursor:"pointer",flexShrink:0}}>Copiar</div>}
          {editing && <span style={{fontSize:14}}>✏️</span>}
        </div>

        {/* Preferencias */}
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:10,textTransform:"uppercase",letterSpacing:0.6}}>Preferencias</div>
        {[[notif,setNotif,"🔔","Notificaciones","Recordatorios de deudas"],[darkMode,setDarkMode,"🌙","Modo oscuro","Tema de la app"]].map(([val,set,ic,nm,desc])=>(
          <div key={nm} style={{display:"flex",alignItems:"center",gap:12,background:"#1A1A1A",borderRadius:14,padding:"12px 16px",marginBottom:8}}>
            <div style={{width:36,height:36,borderRadius:10,background:"rgba(255,255,255,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>{ic}</div>
            <div style={{flex:1}}><div style={{fontSize:13,color:"#fff",fontWeight:500}}>{nm}</div><div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginTop:1}}>{desc}</div></div>
            <div onClick={()=>set(!val)} style={{width:40,height:22,borderRadius:11,background:val?"#A8FF3E":"rgba(255,255,255,0.1)",position:"relative",cursor:"pointer",transition:"background 0.2s",flexShrink:0}}>
              <div style={{position:"absolute",width:16,height:16,background:"#0D0D0D",borderRadius:"50%",top:3,right:val?3:21,transition:"right 0.2s"}}/>
            </div>
          </div>
        ))}

        {/* Zona peligrosa */}
        <div style={{fontSize:11,color:"rgba(255,255,255,0.3)",marginBottom:10,marginTop:8,textTransform:"uppercase",letterSpacing:0.6}}>Cuenta</div>
        {[["🚪","Cerrar sesión","rgba(255,255,255,0.06)","rgba(255,255,255,0.6)",onLogout],["🗑️","Eliminar cuenta","rgba(255,107,107,0.08)","#FF6B6B",onLogout]].map(([ic,lbl,bg,color,fn])=>(
          <div key={lbl} onClick={fn} style={{display:"flex",alignItems:"center",gap:12,background:bg,borderRadius:14,padding:"14px 16px",marginBottom:8,cursor:"pointer",border:`0.5px solid ${color}20`}}>
            <span style={{fontSize:18}}>{ic}</span>
            <div style={{fontSize:14,color,fontWeight:500}}>{lbl}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function BottomNav({ active, onNav }) {
  const items = [
    {id:"home",icon:"🏠",label:"Inicio"},{id:"expenses",icon:"📋",label:"Gastos"},
    {id:"viaje",icon:"✈️",label:"Viaje"},{id:"ranking",icon:"🏆",label:"Ranking"},{id:"perfil",icon:"👤",label:"Perfil"},
  ];
  return (
    <div style={{display:"flex",justifyContent:"space-around",alignItems:"center",padding:"12px 20px 16px",borderTop:"0.5px solid rgba(255,255,255,0.08)",background:"#0D0D0D"}}>
      {items.map(it=>(
        <div key={it.id} onClick={()=>onNav(it.id)} style={{display:"flex",flexDirection:"column",alignItems:"center",gap:3,cursor:"pointer"}}>
          <div style={{fontSize:22}}>{it.icon}</div>
          <div style={{fontSize:10,color:active===it.id?"#A8FF3E":"rgba(255,255,255,0.3)"}}>{it.label}</div>
        </div>
      ))}
    </div>
  );
}

function ExpensesList({ expenses, members, onBack }) {
  return (
    <div style={{display:"flex",flexDirection:"column",paddingBottom:32}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"20px 20px 16px"}}>
        <div onClick={onBack} style={{width:36,height:36,borderRadius:10,background:"#1A1A1A",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:18,color:"rgba(255,255,255,0.6)"}}>←</div>
        <div style={{fontSize:16,fontWeight:500,color:"#fff"}}>Todos los gastos</div>
        <div style={{width:36}}/>
      </div>
      <div style={{padding:"0 20px",display:"flex",flexDirection:"column",gap:8}}>
        {[...expenses].reverse().map(e=>{
          const payer=members.find(m=>m.id===e.paidBy);
          return (
            <div key={e.id} style={{background:"#1A1A1A",borderRadius:16,padding:"13px 16px",display:"flex",alignItems:"center",gap:12}}>
              <div style={{width:42,height:42,borderRadius:12,background:"rgba(255,255,255,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,flexShrink:0}}>{e.icon}</div>
              <div style={{flex:1}}>
                <div style={{fontSize:14,fontWeight:500,color:"#fff",marginBottom:2}}>{e.desc}</div>
                <div style={{fontSize:12,color:"rgba(255,255,255,0.4)"}}>Pagó <span style={{color:"rgba(255,255,255,0.65)"}}>{payer?.name}</span> · {e.date.slice(5).replace("-","/")}</div>
              </div>
              <div style={{textAlign:"right"}}>
                <div style={{fontSize:15,fontWeight:500,color:"#fff"}}>{fmt(e.amount)}</div>
                <div style={{fontSize:11,color:"rgba(255,255,255,0.35)"}}>{fmt(e.amount/e.participants.length)} c/u</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── ROOT ────────────────────────────────────────────────────────────────────
export default function WhoPays() {
  // ── Sesión del usuario ──────────────────────────────────────────────────────
  const [user, setUser] = useState(() => load("wp_user", null));
  // user = { id, name, apellido, phone, alias, photo, color }

  // ── Datos de la app (vacíos por defecto) ────────────────────────────────────
  const [expenses, setExpenses] = useState(() => load("wp_expenses", []));
  const [members,  setMembers]  = useState(() => load("wp_members",  []));
  const [groups,   setGroups]   = useState(() => load("wp_groups",   []));
  const [fondo,    setFondo]    = useState(() => load("wp_fondo", { saldo:0, aportes:[], retiros:[] }));

  // Persistir cambios automáticamente
  useEffect(() => { save("wp_expenses", expenses); }, [expenses]);
  useEffect(() => { save("wp_members",  members);  }, [members]);
  useEffect(() => { save("wp_groups",   groups);   }, [groups]);
  useEffect(() => { save("wp_fondo",    fondo);    }, [fondo]);
  useEffect(() => { if(user) save("wp_user", user); }, [user]);

  const [screen, setScreen]     = useState(user ? "home" : "onboarding");
  const [lastExpense, setLastExpense] = useState(null);
  const [toast, showToast]      = useToast();

  const [showQR, setShowQR]                     = useState(false);
  const [waReminderTarget, setWAReminderTarget]  = useState(null);
  const [mpTarget, setMPTarget]                  = useState(null);

  // Grupo activo (primero de la lista o uno vacío si no hay)
  const activeGroup = groups[0] || { id:"", name:"Mi grupo", inviteLink:"https://whopays.app/join/nuevo" };

  // Al crear cuenta: guardamos el usuario y lo agregamos como miembro
  const handleRegister = (userData) => {
    const newUser = {
      id: "U" + Date.now(),
      ...userData,
      color: MEMBER_COLORS[Math.floor(Math.random() * MEMBER_COLORS.length)],
      you: true,
    };
    setUser(newUser);
    setMembers([newUser]);
    save("wp_user", newUser);
    setScreen("home");
  };

  const handleLogout = () => {
    localStorage.clear();
    setUser(null);
    setExpenses([]);
    setMembers([]);
    setGroups([]);
    setFondo({ saldo:0, aportes:[], retiros:[] });
    setScreen("onboarding");
  };

  const handleSaveExpense = (e) => {
    const newE = { ...e, id: Date.now() };
    setExpenses(prev => [...prev, newE]);
    setLastExpense(newE);
    setScreen("confirm");
  };

  const showNav = !["onboarding","add","confirm"].includes(screen);

  const screens = {
    onboarding: <Onboarding onDone={handleRegister} />,
    home:       <Home expenses={expenses} members={members} groups={groups} user={user} onNav={setScreen} showToast={showToast} setShowQR={setShowQR} />,
    add:        <AddExpense members={members} user={user} onSave={handleSaveExpense} onBack={()=>setScreen("home")} />,
    confirm:    lastExpense ? <Confirmation expense={lastExpense} members={members} onBack={()=>setScreen("home")} onAnother={()=>setScreen("add")} showToast={showToast} setWAReminderTarget={setWAReminderTarget} /> : null,
    ranking:    <Ranking members={members} expenses={expenses} onBack={()=>setScreen("home")} showToast={showToast} setWAReminderTarget={setWAReminderTarget} setMPTarget={setMPTarget} />,
    viaje:      <ModoViaje expenses={expenses} members={members} onBack={()=>setScreen("home")} onAddExpense={()=>setScreen("add")} />,
    expenses:   <ExpensesList expenses={expenses} members={members} onBack={()=>setScreen("home")} />,
    fondo:      <FondoComunScreen fondo={fondo} setFondo={setFondo} members={members} onBack={()=>setScreen("home")} showToast={showToast} />,
    perfil:     <ProfileScreen user={user} setUser={(u)=>{setUser(u);save("wp_user",u);}} onBack={()=>setScreen("home")} showToast={showToast} onLogout={handleLogout} />,
  };

  return (
    <>
      <style>{`
        @keyframes fadeInUp  { from{transform:translateY(10px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes slideUp   { from{transform:translateY(60px);opacity:0} to{transform:translateY(0);opacity:1} }
        @keyframes spin      { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        * { box-sizing:border-box; }
        select option { background:#1A1A1A; color:#fff; }
        ::-webkit-scrollbar { display:none; }
      `}</style>
      <div style={{display:"flex",justifyContent:"center",background:"#111",padding:"20px 12px",minHeight:"100vh"}}>
        <div style={{width:"100%",maxWidth:390,background:"#0D0D0D",borderRadius:32,overflow:"hidden",border:"0.5px solid rgba(255,255,255,0.1)",display:"flex",flexDirection:"column",minHeight:680,fontFamily:"system-ui,sans-serif",position:"relative"}}>
          <div style={{flex:1,overflowY:"auto",scrollbarWidth:"none"}}>
            {screens[screen] || screens["home"]}
          </div>
          {showNav && <BottomNav active={screen} onNav={setScreen} />}
        </div>
      </div>
      {showQR && <QRModal group={activeGroup} members={members} onClose={()=>setShowQR(false)} showToast={showToast} />}
      {waReminderTarget && <WhatsAppReminderModal {...waReminderTarget} group={activeGroup} onClose={()=>setWAReminderTarget(null)} />}
      {mpTarget && <MercadoPagoModal {...mpTarget} onClose={()=>setMPTarget(null)} showToast={showToast} />}
      <Toast msg={toast} />
    </>
  );
}
