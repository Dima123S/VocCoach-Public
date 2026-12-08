package com.example.voccoach

import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity

class AddWordActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_add_word)

        val englishInput = findViewById<EditText>(R.id.englishInput)
        val polishInput = findViewById<EditText>(R.id.polishInput)
        val contextInput = findViewById<EditText>(R.id.contextInput)

        findViewById<Button>(R.id.saveButton).setOnClickListener {
            val english = englishInput.text.toString().trim()
            val polish = polishInput.text.toString().trim()
            val sentence = contextInput.text.toString().trim()

            if (english.isEmpty() || polish.isEmpty() || sentence.isEmpty()) {
                Toast.makeText(this, "Wypełnij wszystkie pola", Toast.LENGTH_SHORT).show()
            } else {
                val words = WordStorage.load(this)
                words.add(Word(english, polish, sentence))
                WordStorage.save(this, words)
                Toast.makeText(this, "Zapisano", Toast.LENGTH_SHORT).show()
                finish()
            }
        }

        findViewById<Button>(R.id.backButton).setOnClickListener {
            finish()
        }
    }
}
