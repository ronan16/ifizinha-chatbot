import React, { useState } from 'react'
import { api } from '../lib/api.js'

export default function Chat(){
  const [q, setQ] = useState('')
  const [ans, setAns] = useState('')
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(false)

  async function ask(){
    if (!q.trim()) return
    setLoading(true); setAns(''); setMeta(null)
    try{
      const r = await api.chat(q.trim())
      setAns(r.text || '(sem texto)')
      setMeta({ keywords: r.keywords || [], usedDocs: r.usedDocs || [] })
    }catch(e){
      setAns('Ops! Erro ao responder. Veja o console.')
      console.error(e)
    }finally{
      setLoading(false)
    }
  }

  return (
    <>
      <div className="row">
        <input
          placeholder="Pergunte algo (ex.: Como solicitar bolsa?)"
          value={q}
          onChange={e=>setQ(e.target.value)}
          onKeyDown={e=>{ if(e.key==='Enter') ask() }}
        />
        <button onClick={ask} disabled={loading}>{loading ? '...' : 'Perguntar'}</button>
      </div>

      {meta && (
        <div className="small" style={{marginTop:8}}>
          Palavras-chave: {meta.keywords.map(k=>`#${k}`).join(' ')}<br/>
          Fontes: {meta.usedDocs.map(d=>d.title).join(' • ')}
        </div>
      )}

      {ans && (
        <div className="card" style={{marginTop:12}}>
          <div className="answer">{ans}</div>
        </div>
      )}
    </>
  )
}
