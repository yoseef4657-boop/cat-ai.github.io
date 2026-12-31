#!/data/data/com.termux/files/usr/bin/bash

clear
echo "==== صانع روابط .com ===="

read -p "Add CatAI: " site

link="https://$site.com"

echo "الرابط: $link"

echo "$link" > link.txt

echo "تم الحفظ في link.txt"

echo ""

termux-open "$link"

echo "تم فتحه في المتصفح"
