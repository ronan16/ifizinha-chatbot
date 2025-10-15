import React, { useState } from 'react'
import { api } from '../lib/api.js'

export default function KbForm(){
  const [title, setTitle] = useState('')
  const [body, setBody]   = useState('')
  const [tags, setTags]   = useState('alunos,bolsas')
  const [saving, setSaving] = useState(false)
  const WRITE_TOKEN = 'IFIZINHA_DEV_TOKEN' // igual ao backend local

  async function submit(){
    if (!title || !body) return alert('Preencha título e texto.')
    setSaving(true)
    try{
      const payload = {
        title, body,
        tags: tags.split(',').map(s=>s.trim()).filter(Boolean),
        writeToken: WRITE_TOKEN
      }
      const r = await api.kbCreate(payload)
      alert(`Salvo! ID: ${r.id}\nkeywords: ${r.keywords.join(', ')}`)
      setTitle(''); setBody(''); setTags('')
    }catch(e){
      alert('Erro ao salvar: ' + e.message)
    }finally{
      setSaving(false)
    }
  }

  return (
    <>
      <input placeholder="Título" value={title} onChange={e=>setTitle(e.target.value)} />
      <textarea rows={8} placeholder="Texto completo (não estruturado)" value={body} onChange={e=>setBody(e.target.value)} />
      <input placeholder="tags (vírgulas)" value={tags} onChange={e=>setTags(e.target.value)} />
      <div className="row" style={{marginTop:8}}>
        <button onClick={submit} disabled={saving}>{saving ? 'Salvando...' : 'Salvar no banco'}</button>
      </div>
      <p className="small" style={{marginTop:8}}>*keywords são geradas no backend (sem custo).</p>
    </>
  )
}
