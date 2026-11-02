/**
 * VoiceChatWidget.tsx — Voice-enabled chat component using Web Speech API.
 * Provides speech recognition (voice input) and speech synthesis (voice output).
 */

import React, { useState, useRef, useEffect, useCallback } from "react";
import { DeliveryPlatformManager } from "../../modules/delivery/DeliveryPlatformManager";

interface VoiceChatWidgetProps {
  branchSlug: string;
  agentName?: string;
  onMessage?: (message: string, isUser: boolean) => void;
  className?: string;
}

interface ChatMessage {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: Date;
  isVoice?: boolean;
}

export const VoiceChatWidget: React.FC<VoiceChatWidgetProps> = ({
  branchSlug,
  agentName = "Assistente AlEx",
  onMessage,
  className = "",
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const synthesisRef = useRef<SpeechSynthesisUtterance | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const selectedVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize Web Speech API
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const speechSynthesis = window.speechSynthesis;

    if (!SpeechRecognition || !speechSynthesis) {
      setError("Web Speech API não suportado neste navegador");
      setIsSupported(false);
      return;
    }

    setIsSupported(true);

    // Initialize recognition
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "pt-BR";
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setError(null);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      console.error("Speech recognition error:", event.error);
      setError(`Erro de reconhecimento: ${event.error}`);
      setIsListening(false);
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript.trim()) {
        setInputText(finalTranscript.trim());
        handleSendMessage();
      }
    };

    recognitionRef.current = recognition;

    // Load voices
    const loadVoices = () => {
      const voices = speechSynthesis.getVoices();
      voicesRef.current = voices;

      // Prefer Portuguese voices
      const ptVoice = voices.find(
        (v) => v.lang.startsWith("pt") || v.lang.startsWith("pt-BR")
      );
      selectedVoiceRef.current = ptVoice || voices[0] || null;
    };

    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;

    return () => {
      recognition.abort();
      speechSynthesis.cancel();
    };
  }, [branchSlug]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speak = useCallback(
    (text: string) => {
      if (!window.speechSynthesis || !selectedVoiceRef.current) return;

      // Cancel any ongoing speech
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = selectedVoiceRef.current;
      utterance.lang = "pt-BR";
      utterance.rate = 1;
      utterance.pitch = 1;
      utterance.volume = 1;

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      synthesisRef.current = utterance;
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const startListening = useCallback(() => {
    if (recognitionRef.current && !isListening) {
      setInputText("");
      recognitionRef.current.start();
    }
  }, [isListening]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current && isListening) {
      recognitionRef.current.stop();
    }
  }, [isListening]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  const handleSendMessage = useCallback(async () => {
    if (!inputText.trim()) return;

    const userMessage = inputText.trim();
    setInputText("");

    // Add user message
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      content: userMessage,
      isUser: true,
      timestamp: new Date(),
      isVoice: isListening,
    };

    setMessages((prev) => [...prev, userMsg]);
    onMessage?.(userMessage, true);

    try {
      // Call backend agent chat
      const response = await DeliveryPlatformManager.chatWithPublicMenuAgent(
        branchSlug,
        userMessage,
        3.5, // default distance
        [], // cart
        messages
          .filter((m) => !m.isVoice) // Don't include voice-only messages in history
          .slice(-12)
          .map((m) => ({ role: m.isUser ? "user" : "assistant", content: m.content }))
      );

      // Add assistant response
      const assistantMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        content: response.answer,
        isUser: false,
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      onMessage?.(response.answer, false);

      // Speak the response
      speak(response.answer);
    } catch (err) {
      console.error("Chat error:", err);
      const errorMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        content: "Desculpe, ocorreu um erro. Tente novamente.",
        isUser: false,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
      speak("Desculpe, ocorreu um erro. Tente novamente.");
    }
  }, [inputText, isListening, branchSlug, messages, speak, onMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const clearChat = () => {
    setMessages([]);
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  };

  return (
    <div
      className={`voice-chat-widget ${className}`}
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        maxHeight: "500px",
        border: "1px solid #e0e0e0",
        borderRadius: "12px",
        background: "#fff",
        fontFamily: "system-ui, -apple-system, sans-serif",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "16px",
          borderBottom: "1px solid #e0e0e0",
          background: "#fafafa",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "50%",
              background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              fontWeight: "bold",
              fontSize: "18px",
            }}
          >
            🤖
          </div>
          <div>
            <div style={{ fontWeight: "600", fontSize: "16px" }}>{agentName}</div>
            <div style={{ fontSize: "12px", color: "#666" }}>Filial: {branchSlug}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              fontSize: "11px",
              padding: "4px 8px",
              borderRadius: "12px",
              background: isSupported ? "#e8f5e9" : "#ffebee",
              color: isSupported ? "#2e7d32" : "#c62828",
            }}
          >
            {isSupported ? "Voz ativa" : "Voz indisponível"}
          </span>
          <button
            onClick={clearChat}
            style={{
              padding: "6px 12px",
              border: "none",
              background: "transparent",
              color: "#666",
              cursor: "pointer",
              fontSize: "12px",
              borderRadius: "6px",
            }}
          >
            Limpar
          </button>
        </div>
      </div>

      {/* Messages */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        {messages.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              color: "#999",
              padding: "24px",
              fontSize: "14px",
            }}
          >
            <div style={{ fontSize: "32px", marginBottom: "8px" }}>💬</div>
            <div>Olá! Como posso ajudar você hoje?</div>
            <div style={{ fontSize: "12px", marginTop: "8px", color: "#aaa" }}>
              Clique no microfone para falar ou digite sua mensagem
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              style={{
                display: "flex",
                justifyContent: msg.isUser ? "flex-end" : "flex-start",
                animation: "fadeIn 0.3s ease",
              }}
            >
              <div
                style={{
                  maxWidth: "80%",
                  padding: "12px 16px",
                  borderRadius: msg.isUser
                    ? "18px 18px 4px 18px"
                    : "18px 18px 18px 4px",
                  background: msg.isUser
                    ? "linear-gradient(135deg, #667eea 0%, #764ba2 100%)"
                    : "#f5f5f5",
                  color: msg.isUser ? "white" : "#333",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                }}
              >
                <div style={{ fontSize: "14px", lineHeight: "1.5" }}>
                  {msg.content}
                </div>
                <div
                  style={{
                    fontSize: "10px",
                    marginTop: "4px",
                    opacity: 0.7,
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span>{msg.timestamp.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                  {msg.isVoice && <span style={{ fontSize: "10px" }}>🎤</span>}
                </div>
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error display */}
      {error && (
        <div
          style={{
            padding: "8px 16px",
            background: "#fff3e0",
            color: "#e65100",
            fontSize: "12px",
            borderTop: "1px solid #ffe0b2",
          }}
        >
          {error}
        </div>
      )}

      {/* Input area */}
      <div
        style={{
          padding: "12px 16px",
          borderTop: "1px solid #e0e0e0",
          background: "#fafafa",
          display: "flex",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <button
          onClick={toggleListening}
          disabled={!isSupported}
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            border: "none",
            background: isListening
              ? "linear-gradient(135deg, #ef5350 0%, #e53935 100%)"
              : "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
            color: "white",
            cursor: isSupported ? "pointer" : "not-allowed",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "20px",
            transition: "all 0.2s",
            boxShadow: isListening ? "0 0 0 3px rgba(239, 83, 80, 0.4)" : "none",
            opacity: isSupported ? 1 : 0.5,
          }}
          aria-label={isListening ? "Parar de ouvir" : "Falar"}
        >
          {isListening ? "🛑" : "🎤"}
        </button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Digite sua mensagem ou clique no microfone..."
          style={{
            flex: 1,
            padding: "12px 16px",
            border: "1px solid #ddd",
            borderRadius: "24px",
            fontSize: "14px",
            outline: "none",
            transition: "border-color 0.2s, box-shadow 0.2s",
          }}
          onFocus={(e) => {
            e.target.style.borderColor = "#667eea";
            e.target.style.boxShadow = "0 0 0 3px rgba(102, 126, 234, 0.2)";
          }}
          onBlur={(e) => {
            e.target.style.borderColor = "#ddd";
            e.target.style.boxShadow = "none";
          }}
        />

        <button
          onClick={handleSendMessage}
          disabled={!inputText.trim()}
          style={{
            width: "44px",
            height: "44px",
            borderRadius: "50%",
            border: "none",
            background: inputText.trim()
              ? "linear-gradient(135deg, #667eea 0%, #764ba2 100%)"
              : "#e0e0e0",
            color: inputText.trim() ? "white" : "#999",
            cursor: inputText.trim() ? "pointer" : "not-allowed",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "18px",
            transition: "all 0.2s",
          }}
          aria-label="Enviar mensagem"
        >
          📤
        </button>
      </div>
    </div>
  );
};

export default VoiceChatWidget;