package com.example.voccoach

import android.content.Intent
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.ListView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity

class VocabularyActivity : AppCompatActivity() {
    private lateinit var listView: ListView
    private lateinit var countText: TextView
    private var words = mutableListOf<Word>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_vocabulary)

        listView = findViewById(R.id.wordList)
        countText = findViewById(R.id.countText)

        findViewById<Button>(R.id.addButton).setOnClickListener {
            startActivity(Intent(this, AddWordActivity::class.java))
        }

        findViewById<Button>(R.id.backButton).setOnClickListener {
            finish()
        }

        listView.setOnItemClickListener { _, _, position, _ ->
            val word = words[position]
            AlertDialog.Builder(this)
                .setTitle("Usunąć słowo?")
                .setMessage("${word.english} — ${word.polish}")
                .setPositiveButton("Usuń") { _, _ ->
                    words.removeAt(position)
                    WordStorage.save(this, words)
                    showWords()
                    Toast.makeText(this, "Usunięto: ${word.english}", Toast.LENGTH_SHORT).show()
                }
                .setNegativeButton("Anuluj", null)
                .show()
        }
    }

    override fun onResume() {
        super.onResume()
        words = WordStorage.load(this)
        showWords()
    }

    private fun showWords() {
        countText.text = "Słów: ${words.size} (dotknij słowo, aby usunąć)"
        val items = words.map { "${it.english} — ${it.polish}\n${it.context}" }
        listView.adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, items)
    }
}
