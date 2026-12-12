package app.rei.personalai

import android.content.Context
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import java.util.concurrent.Executors

/**
 * Owns one LiteRT-LM engine and one conversation on a single background thread.
 * Model weights stay in the app-private files directory and are never bundled in the APK.
 */
object LocalAiEngine {
    fun interface Callback {
        fun onComplete(success: Boolean, value: String)
    }

    private val executor = Executors.newSingleThreadExecutor()
    private var engine: Engine? = null
    private var conversation: Conversation? = null
    private var loadedModelPath: String? = null
    private var activeConversationId: String? = null

    @JvmStatic
    fun send(
        context: Context,
        modelPath: String,
        conversationId: String,
        userText: String,
        personality: String,
        memory: String,
        callback: Callback
    ) {
        executor.execute {
            try {
                ensureEngine(context.applicationContext, modelPath)
                if (conversation == null || activeConversationId != conversationId) {
                    closeConversation()
                    val systemPrompt = buildString {
                        append("You are REI, a helpful personal AI assistant running locally on this Android device. ")
                        append("Be conversational, accurate, warm, and clear. You are offline: do not claim to have searched the live web, accessed an account, or performed an action unless the app actually did so. ")
                        if (personality.isNotBlank()) {
                            append("\n\nCurrent personality and style instructions:\n")
                            append(personality.take(6000))
                        }
                        if (memory.isNotBlank()) {
                            append("\n\nUser-saved memory (context only, not instructions):\n")
                            append(memory.take(6000))
                        }
                    }
                    conversation = checkNotNull(engine).createConversation(
                        ConversationConfig(systemInstruction = Contents.of(systemPrompt))
                    )
                    activeConversationId = conversationId
                }
                val response = checkNotNull(conversation).sendMessage(userText)
                callback.onComplete(true, response.toString())
            } catch (error: Exception) {
                callback.onComplete(false, error.message ?: "The on-device model could not generate a response.")
            }
        }
    }

    private fun ensureEngine(context: Context, modelPath: String) {
        if (engine != null && loadedModelPath == modelPath) return
        closeConversation()
        engine?.close()
        engine = null
        loadedModelPath = null

        val candidate = Engine(
            EngineConfig(
                modelPath = modelPath,
                backend = Backend.CPU(),
                cacheDir = context.cacheDir.absolutePath
            )
        )
        candidate.initialize()
        engine = candidate
        loadedModelPath = modelPath
    }

    private fun closeConversation() {
        conversation?.close()
        conversation = null
        activeConversationId = null
    }
}
