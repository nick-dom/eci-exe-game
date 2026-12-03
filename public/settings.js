/* =========================================================
   ECI.EXE — ajustes (acessibilidade, áudio, controles, dificuldade)
   Tudo persistido em ECI.memory.settings (localStorage / sync).
   ========================================================= */
(function(){
"use strict";

const $ = id => document.getElementById(id);
const els = {
  difficulty: $('setDifficulty'), volume: $('setVolume'), music: $('setMusic'), sfx: $('setSfx'),
  captions: $('setCaptions'), reduceMotion: $('setReduceMotion'), autoAim: $('setAutoAim'),
  softCrash: $('setSoftCrash'), haptics: $('setHaptics'), leftHand: $('setLeftHand'), hudScale: $('setHudScale'),
};

function apply(){
  const s = ECI.memory.settings;
  document.body.classList.toggle('reduce-motion', !!s.reduceMotion);
  document.body.classList.toggle('leftHand', !!s.leftHand);
  document.documentElement.style.setProperty('--hud-scale', String(s.hudScale || 1));
  const g = window.ECI_GAME;
  if(g){
    g.audio.setVolume(s.volume);
    g.audio.setSfx(s.sfx);
    g.audio.setMusic(s.music);
    g.fitStage();
  }
  if(window.ECI_MOBILE) ECI_MOBILE.relayout();
}

function reflect(){
  const s = ECI.memory.settings;
  els.difficulty.value = s.difficulty;
  els.volume.value = Math.round(s.volume * 100);
  els.hudScale.value = Math.round((s.hudScale || 1) * 100);
  ['music','sfx','captions','reduceMotion','autoAim','softCrash','haptics','leftHand'].forEach(k=>{ els[k].checked = !!s[k]; });
}

function bind(){
  els.difficulty.addEventListener('change', ()=>{ ECI.memory.settings.difficulty = els.difficulty.value; commit(); });
  els.volume.addEventListener('input', ()=>{ ECI.memory.settings.volume = Number(els.volume.value)/100; commit(); });
  els.hudScale.addEventListener('input', ()=>{ ECI.memory.settings.hudScale = Number(els.hudScale.value)/100; commit(); });
  ['music','sfx','captions','reduceMotion','autoAim','softCrash','haptics','leftHand'].forEach(k=>{
    els[k].addEventListener('change', ()=>{ ECI.memory.settings[k] = els[k].checked; commit(); });
  });
}
function commit(){
  apply();
  ECI.saveMemory();
  if(ECI.onSettings) ECI.onSettings(ECI.memory.settings);
}

ECI.loadMemory().then(()=>{ reflect(); apply(); bind(); });
window.ECI_SETTINGS = { apply, reflect };
})();
