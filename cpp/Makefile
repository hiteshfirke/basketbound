CXX ?= clang++
CXXFLAGS ?= -std=c++17 -O2 -Wall -Wextra -pedantic
DATA := $(abspath ../data)
BUILD := build

all: $(BUILD)/server $(BUILD)/tests $(BUILD)/build_items

$(BUILD)/server: server.cpp benchmark.cpp basketbound.cpp basketbound.hpp benchmark.hpp building_blocks.hpp | $(BUILD)
	$(CXX) $(CXXFLAGS) -isystem third_party server.cpp benchmark.cpp basketbound.cpp -o $@ -pthread

$(BUILD)/tests: tests.cpp basketbound.cpp basketbound.hpp building_blocks.hpp | $(BUILD)
	$(CXX) $(CXXFLAGS) -DBASKETBOUND_DATA='"$(DATA)"' tests.cpp basketbound.cpp -o $@

$(BUILD)/build_items: build_items.cpp basketbound.cpp basketbound.hpp building_blocks.hpp | $(BUILD)
	$(CXX) $(CXXFLAGS) build_items.cpp basketbound.cpp -o $@

$(BUILD):
	mkdir -p $(BUILD)

test: $(BUILD)/tests
	./$(BUILD)/tests

# Starts the server on a free port and checks every endpoint's JSON contract.
api-test: $(BUILD)/server
	python3 ../tests/api_smoke.py

# Rebuild data/items.csv after editing data/prices.csv.
data: $(BUILD)/build_items
	./$(BUILD)/build_items $(DATA)

# Checks the data files against each other and that items.csv matches what build_items makes now.
data-check: $(BUILD)/build_items
	python3 ../tests/data_check.py $(DATA) --build-items $(BUILD)/build_items

run: $(BUILD)/server
	./$(BUILD)/server

clean:
	rm -rf $(BUILD)

.PHONY: all test api-test data data-check run clean
