package com.example.voccoach

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

object WordStorage {
    private const val PREFS = "voccoach"
    private const val KEY = "words"

    fun load(context: Context): MutableList<Word> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val json = prefs.getString(KEY, null) ?: return defaultWords()
        val array = JSONArray(json)
        val words = mutableListOf<Word>()
        for (i in 0 until array.length()) {
            val obj = array.getJSONObject(i)
            words.add(Word(obj.getString("english"), obj.getString("polish"), obj.getString("context")))
        }
        return words
    }

    fun save(context: Context, words: List<Word>) {
        val array = JSONArray()
        for (word in words) {
            val obj = JSONObject()
            obj.put("english", word.english)
            obj.put("polish", word.polish)
            obj.put("context", word.context)
            array.put(obj)
        }
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY, array.toString()).apply()
    }

    private fun defaultWords(): MutableList<Word> {
        return mutableListOf(
            Word("cat", "kot", "The cat is sleeping on the sofa."),
            Word("dog", "pies", "My dog loves to play in the park."),
            Word("house", "dom", "We live in a small house near the river."),
            Word("book", "książka", "I am reading a very interesting book."),
            Word("water", "woda", "Can I have a glass of water, please?"),
            Word("friend", "przyjaciel", "She is my best friend from school."),
            Word("school", "szkoła", "School starts at eight o'clock."),
            Word("apple", "jabłko", "He eats an apple every morning."),
            Word("car", "samochód", "My father drives a red car."),
            Word("city", "miasto", "Kraków is a beautiful city."),
            Word("teacher", "nauczyciel", "Our teacher explains everything very well."),
            Word("weather", "pogoda", "The weather is nice today.")
        )
    }
}
