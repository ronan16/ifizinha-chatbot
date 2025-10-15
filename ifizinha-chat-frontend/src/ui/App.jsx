import React from 'react'
import Chat from './Chat.jsx'
import KbForm from './KbForm.jsx'

export default function App(){
  return (
    <div className="container">
      <div className="card">
        <div className="title">📚 Cadastro rápido na Base (protótipo)</div>
        <KbForm />
      </div>
      <div className="card">
        <div className="title">💬 ChatBot IFizinha (responde só do banco)</div>
        <Chat />
      </div>
    </div>
  )
}
