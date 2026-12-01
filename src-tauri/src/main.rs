// Nasconde la console di Windows nelle build di rilascio.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    artnetstage_lib::run()
}
