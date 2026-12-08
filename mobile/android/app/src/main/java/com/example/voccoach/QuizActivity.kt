package com.example.voccoach

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

class QuizActivity : AppCompatActivity() {
    private var index = 0
    private var score = 0
    private var words = listOf<Word>()
    private var questions = listOf<Word>()
    private lateinit var questionText: TextView
    private lateinit var scoreText: TextView
    private lateinit var resultText: TextView
    private lateinit var contextText: TextView
    private lateinit var nextButton: Button
    private lateinit var optionButtons: List<Button>

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_quiz)

        questionText = findViewById(R.id.questionText)
        scoreText = findViewById(R.id.scoreText)
        resultText = findViewById(R.id.resultText)
        contextText = findViewById(R.id.contextText)
        nextButton = findViewById(R.id.nextButton)
        optionButtons = listOf(
            findViewById(R.id.option1),
            findViewById(R.id.option2),
            findViewById(R.id.option3),
            findViewById(R.id.option4)
        )

        nextButton.setOnClickListener {
            index++
            showQuestion()
        }

        findViewById<Button>(R.id.backButton).setOnClickListener {
            finish()
        }

        words = WordStorage.load(this)
        val englishWords = words.map { it.english }.distinct()
        if (englishWords.size < 4) {
            questionText.text = "Za mało słów.\nDodaj co najmniej 4 słowa w słowniku."
            for (button in optionButtons) {
                button.visibility = View.GONE
            }
            nextButton.visibility = View.GONE
            return
        }

        questions = words.shuffled().take(5)
        showQuestion()
    }

    private fun showQuestion() {
        resultText.text = ""
        contextText.text = ""
        nextButton.visibility = View.GONE

        if (index >= questions.size) {
            questionText.text = "Koniec quizu!"
            scoreText.text = "Wynik: $score / ${questions.size}"
            for (button in optionButtons) {
                button.visibility = View.GONE
            }
            return
        }

        val word = questions[index]
        scoreText.text = "Pytanie ${index + 1} / ${questions.size}"
        questionText.text = "Jak jest po angielsku:\n${word.polish}?"

        val wrong = words.map { it.english }
            .distinct()
            .filter { it != word.english }
            .shuffled()
            .take(3)
        val options = (wrong + word.english).shuffled()

        for (i in optionButtons.indices) {
            val button = optionButtons[i]
            button.text = options[i]
            button.isEnabled = true
            button.visibility = View.VISIBLE
            button.setOnClickListener { checkAnswer(options[i], word) }
        }
    }

    private fun checkAnswer(selected: String, word: Word) {
        for (button in optionButtons) {
            button.isEnabled = false
        }

        if (selected == word.english) {
            score++
            resultText.text = "Dobrze!"
            resultText.setTextColor(Color.parseColor("#16A34A"))
        } else {
            resultText.text = "Źle. Poprawna odpowiedź: ${word.english}"
            resultText.setTextColor(Color.parseColor("#DC2626"))
        }

        contextText.text = "Kontekst: ${word.context}"
        nextButton.visibility = View.VISIBLE
    }
}
