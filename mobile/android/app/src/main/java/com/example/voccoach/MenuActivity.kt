package com.example.voccoach

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

class MenuActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_menu)

        val email = intent.getStringExtra("email") ?: ""
        val welcomeText = findViewById<TextView>(R.id.welcomeText)
        welcomeText.text = "Cześć, $email!"

        findViewById<Button>(R.id.vocabularyButton).setOnClickListener {
            startActivity(Intent(this, VocabularyActivity::class.java))
        }

        findViewById<Button>(R.id.quizButton).setOnClickListener {
            startActivity(Intent(this, QuizActivity::class.java))
        }

        findViewById<Button>(R.id.logoutButton).setOnClickListener {
            startActivity(Intent(this, LoginActivity::class.java))
            finish()
        }
    }
}
